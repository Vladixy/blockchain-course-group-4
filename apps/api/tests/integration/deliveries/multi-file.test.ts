import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath, deliveryContentHash, FILE_LIMITS, hashCanonicalText } from "@group4/shared";
import type { DeliveryDraftDto, DeliveryDto, PreviewMode, ProductDto } from "@group4/shared";
import { expectError, sha256Hex } from "../../helpers/assertions.ts";
import type { TestUser } from "../../helpers/client.ts";
import { fileForm } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import { fundedOrder, randomJpeg, randomPng, tinyPdf } from "../../helpers/flows.ts";
import { inspectVideo, isMp4, testVideo } from "../../helpers/media.ts";
import { freshPair } from "../../helpers/members.ts";

interface Entry {
  bytes: Uint8Array;
  name: string;
  mode: PreviewMode;
  example?: Uint8Array;
}

function deliveryParts(entries: Entry[]): Parameters<typeof fileForm>[0] {
  const parts: Parameters<typeof fileForm>[0] = {};
  for (const [i, entry] of entries.entries()) {
    parts[`file${i}`] = { bytes: entry.bytes, name: entry.name };
    if (entry.example !== undefined)
      parts[`example${i}`] = { bytes: entry.example, name: `example${i}.png`, type: "image/png" };
  }
  parts["previewModes"] = JSON.stringify(entries.map((entry) => entry.mode));
  return parts;
}

function upload(seller: TestUser, orderId: string, entries: Entry[], key?: string) {
  return seller.request<DeliveryDraftDto>("POST", apiPath("orderDeliveries", { id: orderId }), {
    form: fileForm(deliveryParts(entries)),
    ...(key === undefined ? {} : { key }),
  });
}

function preview(user: TestUser, fileId: string) {
  return user.request<Buffer>("GET", apiPath("filePreview", { id: fileId }), { accept: "*/*" });
}

function download(user: TestUser, fileId: string) {
  return user.request<Buffer>("GET", apiPath("fileDownload", { id: fileId }));
}

async function fileRowsOf(app: TestApp, wallet: string): Promise<number> {
  const result = await app.ctx.db.query(
    "SELECT count(*)::int AS n FROM files WHERE owner_wallet = $1 AND deleted_at IS NULL",
    [wallet]
  );
  return Number(result.rows[0]?.["n"]);
}

/** A large image, so the preview's downscaling is visible. */
async function bigPng(width: number, height: number): Promise<Uint8Array> {
  return sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

describe("multi-file deliveries", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  it("hashes several files as an ordered bundle and lists every file and preview in the manifest", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const entries: Entry[] = [
      { bytes: await bigPng(1600, 1200), name: "artwork.png", mode: "AUTO" },
      { bytes: tinyPdf(), name: "licence-notes.pdf", mode: "NONE" },
      { bytes: await randomPng(), name: "layered.png", mode: "CUSTOM", example: await randomJpeg() },
    ];
    const response = await upload(seller, order.id, entries);
    expect(response.status).toBe(201);
    const draft = response.body;

    expect(draft.files.map((file) => file.file.name)).toEqual(entries.map((entry) => entry.name));
    expect(draft.files.map((file) => file.previewMode)).toEqual(["AUTO", "NONE", "CUSTOM"]);
    // file references carry the bare hex digest
    expect(draft.files.map((file) => file.file.sha256)).toEqual(
      entries.map((entry) => sha256Hex(entry.bytes).slice(2))
    );
    expect(draft.contentHash).toBe(deliveryContentHash(entries.map((entry) => sha256Hex(entry.bytes))));
    // Order matters: the same files in another order are another delivery.
    expect(draft.contentHash).not.toBe(
      deliveryContentHash(entries.map((entry) => sha256Hex(entry.bytes)).reverse())
    );
    // The single-file fields mirror the first file.
    expect(draft.finalFile.id).toBe(draft.files[0]?.file.id);
    expect(draft.previewFile?.id).toBe(draft.files[0]?.preview?.id);
    expect(draft.files[1]?.preview).toBeNull();
    expect(draft.files[1]?.checks.map((check) => check.code)).toContain("NO_PREVIEW");

    await seller.send(seller.contract.submitDelivery(order.orderKey, draft.contentHash, draft.manifestHash));
    const shown = await buyer.get<DeliveryDto>("orderDelivery", { id: order.id });
    const confirmed = shown.confirmed;
    expect(confirmed?.deliveryId).toBe(draft.deliveryId);
    expect(confirmed?.manifestMatchesChain).toBe(true);
    expect(hashCanonicalText(confirmed?.manifestCanonical ?? "")).toBe(draft.manifestHash);
    expect(confirmed?.files.map((file) => file.file.id)).toEqual(draft.files.map((file) => file.file.id));

    const manifest = JSON.parse(confirmed?.manifestCanonical ?? "{}") as {
      v: number;
      contentHash: string;
      creator: string;
      files: { fileId: string; sha256: string; preview: { fileId: string; mode: string } | null }[];
    };
    expect(manifest.v).toBe(2);
    expect(manifest.contentHash).toBe(draft.contentHash);
    expect(manifest.creator.toLowerCase()).toBe(seller.address.toLowerCase());
    expect(manifest.files.map((file) => file.fileId)).toEqual(draft.files.map((f) => f.file.id));
    expect(manifest.files.map((file) => file.preview?.mode ?? null)).toEqual(["AUTO", null, "CUSTOM"]);
    expect(manifest.files[0]?.preview?.fileId).toBe(draft.files[0]?.preview?.id);
  });

  it("keeps a single file's content hash equal to its own SHA-256", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const bytes = await randomPng();
    const response = await upload(seller, order.id, [{ bytes, name: "one.png", mode: "NONE" }]);
    expect(response.status).toBe(201);
    expect(response.body.contentHash).toBe(sha256Hex(bytes));
    expect(response.body.files).toHaveLength(1);
  });

  it("makes a small watermarked JPEG preview of an image automatically", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const original = await bigPng(2000, 1000);
    const draft = (await upload(seller, order.id, [{ bytes: original, name: "big.png", mode: "AUTO" }])).body;
    const previewId = draft.files[0]?.preview?.id ?? "";
    const shown = await preview(seller, previewId);
    expect(shown.status).toBe(200);
    expect(shown.headers.get("content-type")).toBe("image/jpeg");
    expect(shown.headers.get("content-disposition")).toBe("inline");
    const meta = await sharp(shown.body).metadata();
    expect(meta.format).toBe("jpeg");
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(800);
    expect(sha256Hex(shown.body)).not.toBe(sha256Hex(original));
  });

  it("makes a short, silent, low-resolution MP4 preview of a video automatically", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const video = await testVideo({ seconds: 20, width: 1280, height: 720, audio: true });
    const response = await upload(seller, order.id, [{ bytes: video, name: "reel.mp4", mode: "AUTO" }]);
    expect(response.status).toBe(201);
    expect(response.body.files[0]?.file.mime).toBe("video/mp4");
    const previewRef = response.body.files[0]?.preview;
    expect(previewRef?.mime).toBe("video/mp4");

    const shown = await preview(seller, previewRef?.id ?? "");
    expect(shown.status).toBe(200);
    expect(shown.headers.get("content-type")).toBe("video/mp4");
    expect(shown.headers.get("accept-ranges")).toBe("bytes");
    expect(isMp4(shown.body)).toBe(true);
    const info = await inspectVideo(shown.body);
    expect(Math.max(info.width, info.height)).toBeLessThanOrEqual(480);
    expect(info.hasAudio).toBe(false);
    // fps=1 sampling counts roughly one frame per second: 15 s at most, give or take one
    expect(info.seconds).toBeLessThanOrEqual(16);
    expect(info.seconds).toBeGreaterThanOrEqual(10);
  });

  it("refuses an automatic preview of a file that is not an image or video, and a custom preview without an example", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const rowsBefore = await fileRowsOf(app, seller.address);
    expectError(
      await upload(seller, order.id, [
        { bytes: await randomPng(), name: "fine.png", mode: "AUTO" },
        { bytes: tinyPdf(), name: "doc.pdf", mode: "AUTO" },
      ]),
      422,
      "UPLOAD_REJECTED"
    );
    expectError(
      await upload(seller, order.id, [{ bytes: await randomPng(), name: "a.png", mode: "CUSTOM" }]),
      400
    );
    // Nothing from the failed uploads is kept, including the first file's finished preview.
    expect(await fileRowsOf(app, seller.address)).toBe(rowsBefore);
    expect((await seller.get<DeliveryDto>("orderDelivery", { id: order.id })).drafts).toEqual([]);
  });

  it("refuses malformed preview modes and file numbering", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const png = { bytes: await randomPng(), name: "a.png" };
    const post = (parts: Parameters<typeof fileForm>[0]) =>
      seller.request("POST", apiPath("orderDeliveries", { id: order.id }), { form: fileForm(parts) });

    expectError(await post({ file0: png }), 400);
    expectError(await post({ file0: png, previewModes: "not json" }), 400);
    expectError(await post({ file0: png, previewModes: JSON.stringify(["AUTO", "NONE"]) }), 400);
    expectError(await post({ file0: png, previewModes: JSON.stringify(["SOMETIMES"]) }), 400);
    expectError(await post({ file0: png, file2: png, previewModes: JSON.stringify(["NONE", "NONE"]) }), 400);
    expectError(await post({ file1: png, previewModes: JSON.stringify(["NONE"]) }), 400);
  });

  it(`accepts up to ${FILE_LIMITS.maxDeliveryFiles} files and applies the size limit to each one`, async () => {
    const small = await startTestApp({ MAX_FINAL_FILE_BYTES: "4096" });
    try {
      const { buyer, seller } = await freshPair(small);
      const order = await fundedOrder(small, buyer, seller);
      const many: Entry[] = Array.from({ length: FILE_LIMITS.maxDeliveryFiles }, (_, i) => ({
        bytes: randomBytes(4096),
        name: `part-${i}.bin`,
        mode: "NONE" as const,
      }));
      const response = await upload(seller, order.id, many);
      expect(response.status).toBe(201);
      expect(response.body.files).toHaveLength(FILE_LIMITS.maxDeliveryFiles);
      expect(response.body.files.every((file) => file.file.sizeBytes === 4096)).toBe(true);

      const oversize = await upload(seller, order.id, [
        { bytes: randomBytes(4096), name: "fits.bin", mode: "NONE" },
        { bytes: randomBytes(4097), name: "over.bin", mode: "NONE" },
      ]);
      expectError(oversize, 413, "FILE_TOO_LARGE");
      expect(oversize.error?.details["field"]).toBe("file1");
    } finally {
      await small.stop();
    }
  });

  it("replays an identical multi-file upload under the same idempotency key", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const entries: Entry[] = [
      { bytes: await randomPng(), name: "a.png", mode: "AUTO" },
      { bytes: tinyPdf(), name: "b.pdf", mode: "NONE" },
    ];
    const key = randomUUID();
    const first = await upload(seller, order.id, entries, key);
    const rowsAfterFirst = await fileRowsOf(app, seller.address);
    const retry = await upload(seller, order.id, entries, key);
    expect(retry.status).toBe(first.status);
    expect(retry.body.deliveryId).toBe(first.body.deliveryId);
    expect(await fileRowsOf(app, seller.address)).toBe(rowsAfterFirst);
    // The same files with other preview choices are a different request.
    expectError(
      await upload(seller, order.id, [{ ...(entries[0] as Entry), mode: "NONE" }, entries[1] as Entry], key),
      409
    );
  });

  it("shows the buyer every preview but no final file until acceptance, then every exact file", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const entries: Entry[] = [
      { bytes: await randomPng(), name: "one.png", mode: "AUTO" },
      { bytes: await randomJpeg(), name: "two.jpg", mode: "CUSTOM", example: await randomPng() },
      { bytes: tinyPdf(), name: "three.pdf", mode: "NONE" },
    ];
    const draft = (await upload(seller, order.id, entries)).body;
    await seller.send(seller.contract.submitDelivery(order.orderKey, draft.contentHash, draft.manifestHash));
    const shown = await buyer.get<DeliveryDto>("orderDelivery", { id: order.id });
    expect(shown.canDownloadFinal).toBe(false);
    for (const file of shown.confirmed?.files ?? []) {
      if (file.preview !== null) expect((await preview(buyer, file.preview.id)).status).toBe(200);
      expect((await download(buyer, file.file.id)).status).toBeGreaterThanOrEqual(400);
      // A final file is never served through the preview route.
      expect((await preview(buyer, file.file.id)).status).toBeGreaterThanOrEqual(400);
    }
    const outsider = (await freshPair(app)).buyer;
    expectError(await preview(outsider, draft.files[0]?.preview?.id ?? ""), 404);

    await buyer.send(buyer.contract.acceptDelivery(order.orderKey));
    expect((await buyer.get<DeliveryDto>("orderDelivery", { id: order.id })).canDownloadFinal).toBe(true);
    for (const [i, file] of draft.files.entries()) {
      const got = await download(buyer, file.file.id);
      expect(got.status, file.file.name).toBe(200);
      expect(sha256Hex(got.body)).toBe(sha256Hex(entries[i]?.bytes ?? new Uint8Array()));
    }
    // Previews stay previews: they are never offered as downloads.
    expect((await download(buyer, draft.files[0]?.preview?.id ?? "")).status).toBeGreaterThanOrEqual(400);
  });

  it("deletes every file and preview of a deleted draft", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const rowsBefore = await fileRowsOf(app, seller.address);
    const draft = (
      await upload(seller, order.id, [
        { bytes: await randomPng(), name: "a.png", mode: "AUTO" },
        { bytes: await randomPng(), name: "b.png", mode: "CUSTOM", example: await randomPng() },
        { bytes: tinyPdf(), name: "c.pdf", mode: "NONE" },
      ])
    ).body;
    expect(await fileRowsOf(app, seller.address)).toBe(rowsBefore + 5);
    expect(
      (
        await seller.request(
          "DELETE",
          apiPath("orderDeliveryDraft", { id: order.id, deliveryId: draft.deliveryId })
        )
      ).status
    ).toBe(204);
    expect(await fileRowsOf(app, seller.address)).toBe(rowsBefore);
    for (const file of draft.files) {
      expectError(await seller.request("GET", apiPath("file", { id: file.file.id })), 404);
      if (file.preview !== null) expectError(await preview(seller, file.preview.id), 404);
    }
  });

  it("does not offer a multi-file delivery for resale yet", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller, { mode: "RESALE_PERMITTED" });
    const draft = (
      await upload(seller, order.id, [
        { bytes: await randomPng(), name: "a.png", mode: "AUTO" },
        { bytes: await randomPng(), name: "b.png", mode: "AUTO" },
      ])
    ).body;
    await seller.send(seller.contract.submitDelivery(order.orderKey, draft.contentHash, draft.manifestHash));
    await buyer.send(buyer.contract.acceptDelivery(order.orderKey));
    await app.sync();
    const response = await seller.request<ProductDto>("POST", apiPath("products"), {
      body: {
        sourceType: "COMMISSION",
        title: "Resold bundle",
        description: "From a multi-file order",
        priceWei: "1000000",
        sourceOrderId: order.id,
      },
    });
    expectError(response, 409);
    expect(response.error?.message).toMatch(/several files/);
  });
});
