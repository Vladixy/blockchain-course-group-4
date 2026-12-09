import { randomBytes } from "node:crypto";
import { crc32 } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import type { CheckCode, ConfigDto, DeliveryDraftDto, DeliveryDto, OrderDto } from "@group4/shared";
import { sha256Hex } from "../../helpers/assertions.ts";
import type { fileForm } from "../../helpers/client.ts";
import { deliveryForm, TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import { fundedOrder, openDispute, randomPng, tinyPdf } from "../../helpers/flows.ts";
import { freshPair } from "../../helpers/members.ts";

type Parts = Parameters<typeof fileForm>[0];

function upload(seller: TestUser, orderId: string, parts: Parts) {
  return seller.request<DeliveryDraftDto>("POST", apiPath("orderDeliveries", { id: orderId }), {
    form: deliveryForm(parts),
  });
}

const codes = (checks: { code: CheckCode }[]) => checks.map((check) => check.code).sort();

interface ZipEntry {
  name: string;
  data: Buffer;
  /** The uncompressed size the central directory claims, if not the real one. */
  declaredSize?: number;
}

/** A stored (uncompressed) ZIP built by hand, so the central directory can say anything. */
function zipArchive(entries: ZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const crc = crc32(entry.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(entry.data.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(entry.data.length, 20);
    central.writeUInt32LE(entry.declaredSize ?? entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, entry.data);
    centrals.push(central, name);
    offset += local.length + name.length + entry.data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

/** Submit a hash on-chain for an upload and return what the buyer is shown. */
async function submitAndView(
  buyer: TestUser,
  seller: TestUser,
  order: OrderDto,
  draft: DeliveryDraftDto
): Promise<DeliveryDto> {
  await seller.send(seller.contract.submitDelivery(order.orderKey, draft.contentHash, draft.manifestHash));
  return buyer.get<DeliveryDto>("orderDelivery", { id: order.id });
}

describe("advisory file checks", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  it("shows FILE_MISSING for a hash submitted without an upload, and a later matching upload clears it", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const bytes = await randomPng();
    const contentHash = sha256Hex(bytes);
    const manifestHash = `0x${randomBytes(32).toString("hex")}`;
    // The seller sends the transaction directly; the server does not gate it.
    await seller.send(seller.contract.submitDelivery(order.orderKey, contentHash, manifestHash));

    const missing = await buyer.get<DeliveryDto>("orderDelivery", { id: order.id });
    expect(missing.onChain?.contentHash).toBe(contentHash);
    expect(missing.confirmed).toBeNull();
    expect(codes(missing.checks)).toEqual(["FILE_MISSING"]);
    expect(missing.checks[0]?.message).toMatch(/no file was uploaded/);
    expect(missing.canDownloadFinal).toBe(false);

    // A different file does not clear it.
    const unrelated = await upload(seller, order.id, {
      final: { bytes: await randomPng(), name: "other.png" },
    });
    expect(unrelated.status).toBe(201);
    expect(codes((await buyer.get<DeliveryDto>("orderDelivery", { id: order.id })).checks)).toEqual([
      "FILE_MISSING",
    ]);

    const matching = await upload(seller, order.id, {
      final: { bytes, name: "late.png", type: "image/png" },
      preview: { bytes: await randomPng(), name: "p.png", type: "image/png" },
    });
    expect(matching.status).toBe(201);
    expect(matching.body.contentHash).toBe(contentHash);
    expect(matching.body.confirmed).toBe(true);
    const found = await buyer.get<DeliveryDto>("orderDelivery", { id: order.id });
    expect(codes(found.checks)).not.toContain("FILE_MISSING");
    expect(found.confirmed?.deliveryId).toBe(matching.body.deliveryId);
    // The manifest the seller signed on-chain was not this upload's, and the buyer is told so.
    expect(found.confirmed?.manifestMatchesChain).toBe(false);
  });

  it("flags an executable named art.png as an unexpected type without blocking submission, acceptance, or download", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const bytes = Buffer.concat([
      Buffer.from("MZ\u0090\u0000\u0003\u0000\u0000\u0000", "latin1"),
      randomBytes(512),
    ]);
    const response = await upload(seller, order.id, {
      final: { bytes, name: "art.png", type: "image/png" },
      preview: { bytes: await randomPng(), name: "preview.png", type: "image/png" },
    });
    expect(response.status).toBe(201);
    expect(codes(response.body.checks)).toEqual(["NOT_SCANNED", "UNEXPECTED_TYPE"]);
    expect(response.body.finalFile.mime).toBe("application/octet-stream");

    const shown = await submitAndView(buyer, seller, order, response.body);
    expect(codes(shown.checks)).toEqual(["NOT_SCANNED", "UNEXPECTED_TYPE"]);
    await buyer.send(buyer.contract.acceptDelivery(order.orderKey));
    const got = await buyer.request<Buffer>(
      "GET",
      apiPath("fileDownload", { id: response.body.finalFile.id })
    );
    expect(got.status).toBe(200);
    expect(sha256Hex(got.body)).toBe(response.body.contentHash);
  });

  it("flags content that contradicts its extension, and passes a PDF and a ZIP with the right names", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const pngAsJpg = await upload(seller, order.id, {
      final: { bytes: await randomPng(), name: "photo.jpg" },
    });
    expect(codes(pngAsJpg.body.checks)).toContain("UNEXPECTED_TYPE");
    const pdf = await upload(seller, order.id, {
      final: { bytes: tinyPdf(), name: "contract.pdf" },
    });
    expect(pdf.body.finalFile.mime).toBe("application/pdf");
    expect(codes(pdf.body.checks)).not.toContain("UNEXPECTED_TYPE");
    const zip = zipArchive([{ name: "readme.txt", data: Buffer.from("hello from a small archive") }]);
    const plainZip = await upload(seller, order.id, { final: { bytes: zip, name: "bundle.zip" } });
    expect(plainZip.body.finalFile.mime).toBe("application/zip");
    expect(codes(plainZip.body.checks)).not.toContain("UNEXPECTED_TYPE");
    expect(codes(plainZip.body.checks)).not.toContain("ARCHIVE_BOMB");
  });

  it("flags a ZIP whose directory declares a huge uncompressed size, without extracting or rejecting it", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const bomb = zipArchive([
      { name: "a.bin", data: Buffer.alloc(64), declaredSize: 0x7fff_0000 },
      { name: "b.bin", data: Buffer.alloc(64), declaredSize: 0x7fff_0000 },
    ]);
    const response = await upload(seller, order.id, { final: { bytes: bomb, name: "bomb.zip" } });
    expect(response.status).toBe(201);
    expect(codes(response.body.checks)).toContain("ARCHIVE_BOMB");
    const shown = await submitAndView(buyer, seller, order, response.body);
    expect(codes(shown.checks)).toContain("ARCHIVE_BOMB");
    // The stored bytes are exactly the uploaded archive.
    const got = await seller.request<Buffer>(
      "GET",
      apiPath("fileDownload", { id: response.body.finalFile.id })
    );
    expect(Buffer.compare(got.body, bomb)).toBe(0);
  });

  it("flags a ZIP that declares more than 10,000 entries", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const entries = Array.from({ length: 10_001 }, (_, i) => ({
      name: `${i}`,
      data: Buffer.alloc(0),
    }));
    const response = await upload(seller, order.id, {
      final: { bytes: zipArchive(entries), name: "many.zip" },
    });
    expect(response.status).toBe(201);
    expect(codes(response.body.checks)).toContain("ARCHIVE_BOMB");
  });

  it("shows NO_PREVIEW when no preview source was uploaded, and NOT_SCANNED with MALWARE_SCANNER=none", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const response = await upload(seller, order.id, {
      final: { bytes: await randomPng(), name: "final.png" },
    });
    expect(response.status).toBe(201);
    expect(response.body.previewFile).toBeNull();
    expect(codes(response.body.checks)).toEqual(["NOT_SCANNED", "NO_PREVIEW"]);
    const shown = await submitAndView(buyer, seller, order, response.body);
    expect(codes(shown.checks)).toEqual(["NOT_SCANNED", "NO_PREVIEW"]);
    expect(shown.confirmed?.previewFile).toBeNull();
    const config = await buyer.get<ConfigDto>("config");
    expect(config.malwareScanner).toBe("none");
  });

  it("shows the same warnings to the named arbitrator and lets the buyer dispute regardless", async () => {
    const { buyer, seller } = await freshPair(app);
    const order = await fundedOrder(app, buyer, seller);
    const response = await upload(seller, order.id, {
      final: { bytes: Buffer.from("plain text, not art"), name: "art.png" },
    });
    await seller.send(
      seller.contract.submitDelivery(order.orderKey, response.body.contentHash, response.body.manifestHash)
    );
    const submitted = await buyer.get<OrderDto>("order", { id: order.id });
    await openDispute(buyer, submitted);
    const arbitrator = TestUser.demo(app, "arbitrator");
    await arbitrator.login();
    const asArbitrator = await arbitrator.get<DeliveryDto>("orderDelivery", { id: order.id });
    expect(codes(asArbitrator.checks)).toEqual(["NOT_SCANNED", "NO_PREVIEW", "UNEXPECTED_TYPE"]);
    expect(asArbitrator.canDownloadFinal).toBe(true);
  });

  it("falls back to NOT_SCANNED when the configured scanner program is missing", async () => {
    const missing = await startTestApp({
      MALWARE_SCANNER: "defender",
      MALWARE_SCANNER_PATH: "C:\\nowhere\\MpCmdRun.exe",
    });
    try {
      const { buyer, seller } = await freshPair(app);
      const order = await fundedOrder(app, buyer, seller);
      const response = await upload(seller.withApp(missing), order.id, {
        final: { bytes: await randomPng(), name: "f.png" },
      });
      expect(response.status).toBe(201);
      expect(codes(response.body.checks)).toContain("NOT_SCANNED");
      expect(
        (await TestUser.demo(missing, "buyer1").request<ConfigDto>("GET", apiPath("config"))).body
          .malwareScanner
      ).toBe("none");
    } finally {
      await missing.stop();
    }
  });
});
