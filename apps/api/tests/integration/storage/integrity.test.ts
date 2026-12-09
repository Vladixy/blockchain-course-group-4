import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import type { DeliveryDraftDto, PurchaseDto } from "@group4/shared";
import { deploymentFilesDir, localPaths } from "../../../src/config/paths.ts";
import { expectError, sha256Hex } from "../../helpers/assertions.ts";
import { fileForm } from "../../helpers/client.ts";
import type { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import { acceptedOrder, fundedOrder, uploadDelivery } from "../../helpers/flows.ts";
import { freshPair } from "../../helpers/members.ts";

describe("stored file integrity", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  async function storedPath(fileId: string): Promise<string> {
    const result = await app.ctx.db.query("SELECT storage_name FROM files WHERE id = $1", [fileId]);
    const name = String(result.rows[0]?.["storage_name"]);
    return join(deploymentFilesDir(app.config, app.ctx.manifest.deploymentId), "private", name);
  }

  const tmpFiles = () =>
    readdirSync(join(localPaths(app.config).tmp, app.ctx.manifest.deploymentId)).length;

  it("encrypts final files at rest: the stored bytes are not the plaintext", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const marker = Buffer.from(`PLAINTEXT-MARKER-${randomBytes(8).toString("hex")}`);
    const draft = await uploadDelivery(
      seller,
      order.id,
      Buffer.concat([marker, randomBytes(256)]),
      false,
    );
    const stored = readFileSync(await storedPath(draft.finalFile.id));
    expect(stored.includes(marker)).toBe(false);
    expect(stored.length).toBe(marker.length + 256);
  });

  it("fails closed with 503 FILE_UNAVAILABLE and releases no plaintext when the ciphertext was tampered with", async () => {
    const { buyer, seller } = await freshPair(app);
    const { order, upload } = await acceptedOrder(app, buyer, seller);
    const path = await storedPath(upload.finalFile.id);
    const bytes = readFileSync(path);
    bytes[bytes.length >> 1] = (bytes[bytes.length >> 1] ?? 0) ^ 0xff;
    writeFileSync(path, bytes);

    for (const user of [buyer, seller]) {
      const response = await user.request(
        "GET",
        apiPath("fileDownload", { id: upload.finalFile.id }),
      );
      expectError(response, 503, "FILE_UNAVAILABLE");
      expect(response.headers.get("content-type")).toMatch(/application\/json/);
      expect(response.headers.get("content-disposition")).toBeNull();
      expect(JSON.stringify(response.body)).not.toMatch(/private|\.bin|\.local/);
    }
    expect(tmpFiles()).toBe(0);
    expect(order.chain?.state).toBe("SETTLED");
  });

  it("fails closed when the recorded digest does not match the decrypted bytes", async () => {
    const { buyer, seller } = await freshPair(app);
    const { upload } = await acceptedOrder(app, buyer, seller);
    await app.ctx.db.query("UPDATE files SET plaintext_sha256 = $2 WHERE id = $1", [
      upload.finalFile.id,
      "ab".repeat(32),
    ]);
    expectError(
      await buyer.request("GET", apiPath("fileDownload", { id: upload.finalFile.id })),
      503,
      "FILE_UNAVAILABLE",
    );
    expect(tmpFiles()).toBe(0);
  });

  it("reports missing bytes as unavailable instead of serving anything", async () => {
    const { buyer, seller } = await freshPair(app);
    const { order, upload } = await acceptedOrder(app, buyer, seller);
    rmSync(await storedPath(upload.finalFile.id));
    expectError(
      await buyer.request("GET", apiPath("fileDownload", { id: upload.finalFile.id })),
      503,
      "FILE_UNAVAILABLE",
    );
    const purchases = await buyer.get<{ items: PurchaseDto[] }>("myPurchases");
    const entry = purchases.items.find((item) => item.resourceId === order.id);
    expect(entry?.kind).toBe("COMMISSION");
    expect(entry?.downloadAvailable).toBe(false);
  });
});

describe("storage quota", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  async function storageUsed(): Promise<number> {
    const result = await app.ctx.db.query(
      "SELECT storage_used_bytes FROM deployments WHERE deployment_id = $1",
      [app.ctx.manifest.deploymentId],
    );
    return Number(result.rows[0]?.["storage_used_bytes"]);
  }

  function privateFiles(): number {
    const dir = join(deploymentFilesDir(app.config, app.ctx.manifest.deploymentId), "private");
    return existsSync(dir) ? readdirSync(dir).length : 0;
  }

  function finalOnly(seller: TestUser, orderId: string, size: number) {
    return seller.request<DeliveryDraftDto>("POST", apiPath("orderDeliveries", { id: orderId }), {
      form: fileForm({ final: { bytes: randomBytes(size), name: "data.bin" } }),
    });
  }

  it("refuses an upload that would pass the quota with an explicit quota error and stores nothing", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const used = await storageUsed();
    const quota = await startTestApp({ STORAGE_QUOTA_BYTES: String(used + 1000) });
    try {
      const filesBefore = privateFiles();
      const response = await finalOnly(seller.withApp(quota), order.id, 5000);
      expectError(response, 413, "QUOTA_EXCEEDED");
      expect(response.error?.details["quotaBytes"]).toBe(used + 1000);
      expect(await storageUsed()).toBe(used);
      expect(privateFiles()).toBe(filesBefore);
      // A file that fits is still accepted.
      expect((await finalOnly(seller.withApp(quota), order.id, 500)).status).toBe(201);
      expect(await storageUsed()).toBe(used + 500);
    } finally {
      await quota.stop();
    }
  });

  it("lets exactly one of two parallel uploads through when only one fits", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const size = 40_000;
    const used = await storageUsed();
    const quota = await startTestApp({ STORAGE_QUOTA_BYTES: String(used + size + size / 2) });
    try {
      const filesBefore = privateFiles();
      const twin = seller.withApp(quota);
      const results = await Promise.all([
        finalOnly(twin, order.id, size),
        finalOnly(twin, order.id, size),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 413]);
      const refused = results.find((r) => r.status === 413);
      expect(refused?.error?.code).toBe("QUOTA_EXCEEDED");
      expect(await storageUsed()).toBe(used + size);
      expect(privateFiles()).toBe(filesBefore + 1);
      const stored = results.find((r) => r.status === 201)?.body;
      const got = await seller.request<Buffer>(
        "GET",
        apiPath("fileDownload", { id: stored?.finalFile.id ?? "" }),
      );
      expect(sha256Hex(got.body)).toBe(stored?.contentHash);
    } finally {
      await quota.stop();
    }
  });
});
