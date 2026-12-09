import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath, FILE_LIMITS } from "@group4/shared";
import type { ConfigDto, DeliveryDraftDto, DeliveryDto, FileRefDto } from "@group4/shared";
import { deploymentFilesDir, localPaths } from "../../../src/config/paths.ts";
import { expectError } from "../../helpers/assertions.ts";
import { fileForm, TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import { fundedOrder, randomPng, uploadDelivery } from "../../helpers/flows.ts";
import { freshPair } from "../../helpers/members.ts";

type Parts = Parameters<typeof fileForm>[0];

function upload(seller: TestUser, orderId: string, parts: Parts, key?: string) {
  return seller.request<DeliveryDraftDto>("POST", apiPath("orderDeliveries", { id: orderId }), {
    form: fileForm(parts),
    ...(key === undefined ? {} : { key }),
  });
}

/** What exists for one deployment on disk: encrypted private files, previews, and temporary files. */
function diskState(app: TestApp) {
  const base = deploymentFilesDir(app.config, app.ctx.manifest.deploymentId);
  const tmp = join(localPaths(app.config).tmp, app.ctx.manifest.deploymentId);
  const list = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);
  return {
    private: list(join(base, "private")).length,
    previews: list(join(base, "previews")).length,
    tmp: list(tmp).length,
  };
}

async function fileRowsOf(app: TestApp, wallet: string): Promise<number> {
  const result = await app.ctx.db.query(
    "SELECT count(*)::int AS n FROM files WHERE owner_wallet = $1",
    [wallet],
  );
  return Number(result.rows[0]?.["n"]);
}

describe("delivery uploads", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  it("accepts a final file exactly at MAX_FINAL_FILE_BYTES and refuses one byte more with 413, storing nothing", async () => {
    const small = await startTestApp({ MAX_FINAL_FILE_BYTES: "4096" });
    try {
      const config = await TestUser.demo(small, "buyer1").request<ConfigDto>(
        "GET",
        apiPath("config"),
      );
      expect(config.body.fileLimits.maxFinalFileBytes).toBe(4096);

      const { buyer, seller } = await freshPair(app);
      const order = await fundedOrder(app, buyer, seller);
      const sellerOnSmall = seller.withApp(small);
      const rowsBefore = await fileRowsOf(app, seller.address);
      const diskBefore = diskState(app);

      const over = await upload(sellerOnSmall, order.id, {
        final: { bytes: randomBytes(4097), name: "over.bin" },
      });
      expectError(over, 413, "FILE_TOO_LARGE");
      expect(over.error?.details["limitBytes"]).toBe(4096);
      expect(await fileRowsOf(app, seller.address)).toBe(rowsBefore);
      expect(diskState(app)).toEqual({ ...diskBefore, tmp: 0 });

      const exact = await upload(sellerOnSmall, order.id, {
        final: { bytes: randomBytes(4096), name: "exact.bin" },
      });
      expect(exact.status).toBe(201);
      expect(exact.body.finalFile.sizeBytes).toBe(4096);
      // The default instance keeps its own, larger limit: the setting is configuration, not code.
      expect(
        (await upload(seller, order.id, { final: { bytes: randomBytes(4097), name: "fine.bin" } }))
          .status,
      ).toBe(201);
    } finally {
      await small.stop();
    }
  });

  it("refuses a preview source over the 5 MiB limit with 413 and stores nothing", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const rowsBefore = await fileRowsOf(app, seller.address);
    const response = await upload(seller, order.id, {
      final: { bytes: await randomPng(), name: "final.png", type: "image/png" },
      preview: {
        bytes: randomBytes(FILE_LIMITS.maxPreviewSourceBytes + 1),
        name: "huge.png",
        type: "image/png",
      },
    });
    expectError(response, 413, "FILE_TOO_LARGE");
    expect(response.error?.details["field"]).toBe("preview");
    expect(await fileRowsOf(app, seller.address)).toBe(rowsBefore);
    expect(diskState(app).tmp).toBe(0);
  });

  it("refuses a preview source that is not a PNG or JPEG image with 415 and stores nothing", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const rowsBefore = await fileRowsOf(app, seller.address);
    const diskBefore = diskState(app);
    for (const preview of [
      {
        bytes: Buffer.from("MZ\u0090\u0000 definitely not an image"),
        name: "preview.png",
        type: "image/png",
      },
      {
        bytes: Buffer.from("GIF89a\u0001\u0000\u0001\u0000\u0000\u0000\u0000;"),
        name: "preview.gif",
        type: "image/gif",
      },
    ]) {
      const response = await upload(seller, order.id, {
        final: { bytes: await randomPng(), name: "final.png" },
        preview,
      });
      expectError(response, 415, "UNSUPPORTED_FILE");
    }
    expect(await fileRowsOf(app, seller.address)).toBe(rowsBefore);
    expect(diskState(app)).toEqual({ ...diskBefore, tmp: 0 });
    expect((await seller.get<DeliveryDto>("orderDelivery", { id: order.id })).drafts).toEqual([]);
  });

  it("refuses an empty final file and an upload without a final file", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    expectError(
      await upload(seller, order.id, { final: { bytes: new Uint8Array(0), name: "empty.png" } }),
      422,
      "UPLOAD_REJECTED",
    );
    expectError(
      await upload(seller, order.id, { preview: { bytes: await randomPng(), name: "p.png" } }),
      400,
    );
    expectError(
      await seller.request("POST", apiPath("orderDeliveries", { id: order.id }), {
        body: { final: "json is not an upload" },
      }),
      415,
      "UNSUPPORTED_FILE",
    );
  });

  it("reduces path-traversal and unsafe file names to a plain name", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const cases: [string, string][] = [
      ["../../../../etc/evil.png", "evil.png"],
      ["..\\..\\Windows\\System32\\evil2.png", "evil2.png"],
      ["C:\\temp\\x<y>|z.png", "x_y__z.png"],
      ["..", "file"],
    ];
    for (const [raw, expected] of cases) {
      const response = await upload(seller, order.id, {
        final: { bytes: await randomPng(16), name: raw, type: "image/png" },
      });
      expect(response.status, raw).toBe(201);
      expect(response.body.finalFile.name, raw).toBe(expected);
      const got = await seller.request(
        "GET",
        apiPath("fileDownload", { id: response.body.finalFile.id }),
      );
      expect(got.status).toBe(200);
      expect(got.headers.get("content-disposition")).toContain(`filename="${expected}"`);
    }
    // Nothing was written next to the data directory or the repository root.
    expect(existsSync(join(app.config.localDir, "evil.png"))).toBe(false);
    expect(existsSync(join(app.config.repoRoot, "evil.png"))).toBe(false);
  });

  it("replays an identical upload under the same idempotency key without storing it twice", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const bytes = await randomPng();
    const key = randomUUID();
    const rowsBefore = await fileRowsOf(app, seller.address);
    const first = await upload(seller, order.id, { final: { bytes, name: "same.png" } }, key);
    const retry = await upload(seller, order.id, { final: { bytes, name: "same.png" } }, key);
    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(retry.body.deliveryId).toBe(first.body.deliveryId);
    expect(retry.body.contentHash).toBe(first.body.contentHash);
    expect(await fileRowsOf(app, seller.address)).toBe(rowsBefore + 1);
    // A different file under the same key is a conflict.
    expectError(
      await upload(
        seller,
        order.id,
        { final: { bytes: await randomPng(), name: "other.png" } },
        key,
      ),
      409,
      "IDEMPOTENCY_CONFLICT",
    );
    expect(await fileRowsOf(app, seller.address)).toBe(rowsBefore + 1);
  });

  it("exposes only the submitted delivery to the buyer, never an unused draft of the same order", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const draftA = await uploadDelivery(seller, order.id);
    const deliveryB = await uploadDelivery(seller, order.id);
    await seller.send(
      seller.contract.submitDelivery(order.orderKey, deliveryB.contentHash, deliveryB.manifestHash),
    );

    const seen = await buyer.get<DeliveryDto>("orderDelivery", { id: order.id });
    expect(seen.confirmed?.deliveryId).toBe(deliveryB.deliveryId);
    expect(seen.drafts).toEqual([]);
    expect(
      (await buyer.request("GET", apiPath("filePreview", { id: deliveryB.previewFile?.id ?? "" })))
        .status,
    ).toBe(200);
    expectError(
      await buyer.request("GET", apiPath("filePreview", { id: draftA.previewFile?.id ?? "" })),
      404,
    );
    expectError(await buyer.request("GET", apiPath("file", { id: draftA.finalFile.id })), 404);
    await buyer.send(buyer.contract.acceptDelivery(order.orderKey));
    // Even with the licence, the unused draft is not part of what the buyer bought.
    expectError(
      await buyer.request("GET", apiPath("fileDownload", { id: draftA.finalFile.id })),
      404,
    );
    expect(
      (await buyer.request("GET", apiPath("fileDownload", { id: deliveryB.finalFile.id }))).status,
    ).toBe(200);

    const sellerView = await seller.get<DeliveryDto>("orderDelivery", { id: order.id });
    expect(sellerView.drafts.map((draft) => draft.deliveryId).sort()).toEqual(
      [draftA.deliveryId, deliveryB.deliveryId].sort(),
    );
    expect(
      sellerView.drafts.find((draft) => draft.deliveryId === deliveryB.deliveryId)?.confirmed,
    ).toBe(true);
  });
});

describe("deleting delivery drafts", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  const removeDraft = (seller: TestUser, orderId: string, deliveryId: string) =>
    seller.request("DELETE", apiPath("orderDeliveryDraft", { id: orderId, deliveryId }));

  async function fileRow(id: string) {
    const result = await app.ctx.db.query(
      "SELECT storage_name, deleted_at FROM files WHERE id = $1",
      [id],
    );
    return result.rows[0] as { storage_name: string; deleted_at: Date | null } | undefined;
  }
  const bytesOnDisk = (storageName: string) =>
    existsSync(
      join(deploymentFilesDir(app.config, app.ctx.manifest.deploymentId), "private", storageName),
    );

  it("with USE_SOFT_DELETE=true hides a deleted draft from every response but keeps its row and bytes", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const draft = await uploadDelivery(seller, order.id);
    expect((await removeDraft(seller, order.id, draft.deliveryId)).status).toBe(204);

    const view = await seller.get<DeliveryDto>("orderDelivery", { id: order.id });
    expect(view.drafts).toEqual([]);
    expectError(await seller.request("GET", apiPath("file", { id: draft.finalFile.id })), 404);
    expectError(
      await seller.request("GET", apiPath("fileDownload", { id: draft.finalFile.id })),
      404,
    );
    const row = await fileRow(draft.finalFile.id);
    expect(row?.deleted_at).toBeInstanceOf(Date);
    expect(bytesOnDisk(row?.storage_name ?? "")).toBe(true);
  });

  it("with USE_SOFT_DELETE=false removes the row and erases the bytes, releasing the quota", async () => {
    const hard = await startTestApp({ USE_SOFT_DELETE: "false" });
    try {
      const { buyer, seller } = await freshPair(app);
      const order = await fundedOrder(app, buyer, seller);
      const draft = await uploadDelivery(seller, order.id);
      const storageName = (await fileRow(draft.finalFile.id))?.storage_name ?? "";
      expect(bytesOnDisk(storageName)).toBe(true);
      const used = async () =>
        Number(
          (
            await app.ctx.db.query(
              "SELECT storage_used_bytes FROM deployments WHERE deployment_id = $1",
              [app.ctx.manifest.deploymentId],
            )
          ).rows[0]?.["storage_used_bytes"],
        );
      const before = await used();

      expect((await removeDraft(seller.withApp(hard), order.id, draft.deliveryId)).status).toBe(
        204,
      );
      expect(await fileRow(draft.finalFile.id)).toBeUndefined();
      expect(bytesOnDisk(storageName)).toBe(false);
      expect(await used()).toBeLessThan(before);
    } finally {
      await hard.stop();
    }
  });

  it("refuses to delete the submitted delivery in either mode", async () => {
    const hard = await startTestApp({ USE_SOFT_DELETE: "false" });
    try {
      const { buyer, seller } = await freshPair(app);
      const order = await fundedOrder(app, buyer, seller);
      const submitted = await uploadDelivery(seller, order.id);
      await seller.send(
        seller.contract.submitDelivery(
          order.orderKey,
          submitted.contentHash,
          submitted.manifestHash,
        ),
      );
      expectError(await removeDraft(seller, order.id, submitted.deliveryId), 409, "NOT_DELETABLE");
      expectError(
        await removeDraft(seller.withApp(hard), order.id, submitted.deliveryId),
        409,
        "NOT_DELETABLE",
      );
      expect((await fileRow(submitted.finalFile.id))?.deleted_at).toBeNull();
      // The buyer can still delete nothing of the seller's.
      expectError(await removeDraft(buyer, order.id, submitted.deliveryId), 404);
      const meta = await seller.get<FileRefDto>("file", { id: submitted.finalFile.id });
      expect(meta.id).toBe(submitted.finalFile.id);
    } finally {
      await hard.stop();
    }
  });
});
