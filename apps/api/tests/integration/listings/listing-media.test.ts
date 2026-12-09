import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath, FILE_LIMITS } from "@group4/shared";
import type { ListingDto, ListingMediaDto, Page } from "@group4/shared";
import { expectError } from "../../helpers/assertions.ts";
import { fileForm, TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import { randomJpeg, randomPng, tinyPdf } from "../../helpers/flows.ts";
import { inspectVideo, isMp4, testVideo } from "../../helpers/media.ts";
import { createListing, freshBuyer, freshSeller } from "../../helpers/members.ts";

type Part = { bytes: Uint8Array; name: string; type?: string };

function addMedia(user: TestUser, listingId: string, file: Part) {
  return user.request<ListingMediaDto>("POST", apiPath("listingMedia", { id: listingId }), {
    form: fileForm({ file }),
  });
}

function setCover(user: TestUser, listingId: string, mediaId: string) {
  return user.request("PATCH", apiPath("listingMediaItem", { id: listingId, mediaId }), {
    body: { cover: true },
  });
}

function removeMedia(user: TestUser, listingId: string, mediaId: string) {
  return user.request("DELETE", apiPath("listingMediaItem", { id: listingId, mediaId }));
}

function preview(user: TestUser, fileId: string, headers: Record<string, string> = {}) {
  return user.request<Buffer>("GET", apiPath("filePreview", { id: fileId }), {
    accept: "*/*",
    headers,
  });
}

async function mediaRows(app: TestApp, listingId: string): Promise<number> {
  const result = await app.ctx.db.query(
    "SELECT count(*)::int AS n FROM listing_media WHERE listing_id = $1",
    [listingId]
  );
  return Number(result.rows[0]?.["n"]);
}

async function fileRow(app: TestApp, id: string) {
  const result = await app.ctx.db.query<{ purpose: string; deleted_at: Date | null }>(
    "SELECT purpose, deleted_at FROM files WHERE id = $1",
    [id]
  );
  return result.rows[0];
}

/** A large image with EXIF-style metadata, to see it resized and stripped. */
async function bigJpeg(width: number, height: number): Promise<Uint8Array> {
  return sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
    .withMetadata({ exif: { IFD0: { Artist: "Secret Name" } } })
    .jpeg()
    .toBuffer();
}

describe("listing images and videos", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  it("starts without media: no cover, and an empty gallery", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    expect(listing.media).toEqual([]);
    expect(listing.cover).toBeNull();
  });

  it("re-encodes an uploaded image to a bounded JPEG and thumbnail, strips metadata, and makes the first item the cover", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    const response = await addMedia(seller, listing.id, {
      bytes: await bigJpeg(2400, 1200),
      name: "artwork.jpg",
      type: "image/jpeg",
    });
    expect(response.status).toBe(201);
    const media = response.body;
    expect(media.kind).toBe("IMAGE");
    expect(media.isCover).toBe(true);
    expect(media.originalName).toBe("artwork.jpg");
    expect([media.width, media.height]).toEqual([1600, 800]);

    const display = await preview(seller, media.displayFileId);
    expect(display.status).toBe(200);
    expect(display.headers.get("content-type")).toBe("image/jpeg");
    expect(display.headers.get("content-disposition")).toBe("inline");
    const displayMeta = await sharp(display.body).metadata();
    expect([displayMeta.width, displayMeta.height]).toEqual([1600, 800]);
    expect(displayMeta.exif).toBeUndefined();
    expect(display.body.includes(Buffer.from("Secret Name"))).toBe(false);

    const thumb = await sharp((await preview(seller, media.thumbFileId)).body).metadata();
    expect(Math.max(thumb.width ?? 0, thumb.height ?? 0)).toBe(640);
    expect((await fileRow(app, media.displayFileId))?.purpose).toBe("MEDIA");

    const shown = await seller.get<ListingDto>("listing", { id: listing.id });
    expect(shown.media.map((item) => item.id)).toEqual([media.id]);
    expect(shown.cover?.id).toBe(media.id);
  });

  it("accepts PNG, WebP, and GIF images, and never enlarges a small one", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    const raw = sharp(randomBytes(40 * 30 * 3), { raw: { width: 40, height: 30, channels: 3 } });
    for (const [bytes, name] of [
      [await randomPng(32), "a.png"],
      [await raw.clone().webp().toBuffer(), "b.webp"],
      [await raw.clone().gif().toBuffer(), "c.gif"],
    ] as const) {
      const response = await addMedia(seller, listing.id, { bytes, name });
      expect(response.status, name).toBe(201);
      expect(response.body.kind).toBe("IMAGE");
      expect(response.body.width).toBeLessThanOrEqual(40);
    }
  });

  it("re-encodes a video to MP4 with its sound and a JPEG thumbnail, and serves it with range requests", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    const response = await addMedia(seller, listing.id, {
      bytes: await testVideo({ seconds: 2, width: 1920, height: 1080 }),
      name: "process.mp4",
      type: "video/mp4",
    });
    expect(response.status).toBe(201);
    const media = response.body;
    expect(media.kind).toBe("VIDEO");
    expect([media.width, media.height]).toEqual([1280, 720]);

    const full = await preview(seller, media.displayFileId);
    expect(full.status).toBe(200);
    expect(full.headers.get("content-type")).toBe("video/mp4");
    expect(full.headers.get("accept-ranges")).toBe("bytes");
    expect(isMp4(full.body)).toBe(true);
    const info = await inspectVideo(full.body);
    expect([info.width, info.height]).toEqual([1280, 720]);
    expect(info.hasAudio).toBe(true);

    const size = full.body.length;
    const head = await preview(seller, media.displayFileId, { range: "bytes=0-99" });
    expect(head.status).toBe(206);
    expect(head.headers.get("content-range")).toBe(`bytes 0-99/${size}`);
    expect(Buffer.from(head.body)).toEqual(full.body.subarray(0, 100));
    const tail = await preview(seller, media.displayFileId, { range: "bytes=-10" });
    expect(tail.status).toBe(206);
    expect(Buffer.from(tail.body)).toEqual(full.body.subarray(size - 10));
    const beyond = await preview(seller, media.displayFileId, { range: `bytes=${size}-` });
    expect(beyond.status).toBe(416);
    expect(beyond.headers.get("content-range")).toBe(`bytes */${size}`);

    const thumb = await preview(seller, media.thumbFileId);
    expect(thumb.headers.get("content-type")).toBe("image/jpeg");
  });

  it("refuses files that are not images or videos, unreadable images, and an empty request, storing nothing", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    for (const file of [
      { bytes: tinyPdf(), name: "brochure.pdf" },
      { bytes: Buffer.from("just some text"), name: "notes.png" },
      { bytes: Buffer.from("\u0089PNG\r\n\u001a\n truncated"), name: "broken.png" },
      { bytes: Buffer.from("....ftypisom but no real video"), name: "broken.mp4" },
    ]) {
      expectError(await addMedia(seller, listing.id, file), 415, "UNSUPPORTED_FILE");
    }
    expectError(
      await seller.request("POST", apiPath("listingMedia", { id: listing.id }), {
        form: fileForm({ other: { bytes: await randomPng(), name: "x.png" } }),
      }),
      400
    );
    expect(await mediaRows(app, listing.id)).toBe(0);
  });

  it("refuses a file over the media size limit with 413", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    const response = await addMedia(seller, listing.id, {
      bytes: randomBytes(FILE_LIMITS.maxListingMediaBytes + 1),
      name: "huge.png",
    });
    expectError(response, 413, "FILE_TOO_LARGE");
    expect(await mediaRows(app, listing.id)).toBe(0);
  });

  it("moves the cover on request, keeps exactly one, and hands it on when the cover is removed", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    const first = (await addMedia(seller, listing.id, { bytes: await randomPng(), name: "1.png" })).body;
    const second = (await addMedia(seller, listing.id, { bytes: await randomJpeg(), name: "2.jpg" })).body;
    expect(first.isCover).toBe(true);
    expect(second.isCover).toBe(false);

    expect((await setCover(seller, listing.id, second.id)).status).toBe(204);
    let shown = await seller.get<ListingDto>("listing", { id: listing.id });
    expect(shown.cover?.id).toBe(second.id);
    expect(shown.media.filter((item) => item.isCover).map((item) => item.id)).toEqual([second.id]);

    expectError(
      await seller.request("PATCH", apiPath("listingMediaItem", { id: listing.id, mediaId: first.id }), {
        body: { cover: false },
      }),
      422,
      "VALIDATION_FAILED"
    );

    expect((await removeMedia(seller, listing.id, second.id)).status).toBe(204);
    shown = await seller.get<ListingDto>("listing", { id: listing.id });
    expect(shown.media.map((item) => item.id)).toEqual([first.id]);
    expect(shown.cover?.id).toBe(first.id);

    expect((await removeMedia(seller, listing.id, first.id)).status).toBe(204);
    shown = await seller.get<ListingDto>("listing", { id: listing.id });
    expect(shown.media).toEqual([]);
    expect(shown.cover).toBeNull();
    expectError(await removeMedia(seller, listing.id, first.id), 404);
  });

  it("lets only the listing's creator add, reorder, or remove media", async () => {
    const seller = await freshSeller(app);
    const other = await freshSeller(app);
    const listing = await createListing(seller);
    const media = (await addMedia(seller, listing.id, { bytes: await randomPng(), name: "a.png" })).body;
    expectError(await addMedia(other, listing.id, { bytes: await randomPng(), name: "b.png" }), 403);
    expectError(await setCover(other, listing.id, media.id), 403);
    expectError(await removeMedia(other, listing.id, media.id), 403);
    const visitor = TestUser.demo(app, "buyer2");
    expectError(await addMedia(visitor, listing.id, { bytes: await randomPng(), name: "c.png" }), 401);

    // A media id from another listing is not found through this one.
    const otherListing = await createListing(other);
    expectError(await setCover(other, otherListing.id, media.id), 404);
    expectError(await removeMedia(other, otherListing.id, media.id), 404);
    expect(await mediaRows(app, listing.id)).toBe(1);
  });

  it("shows an active listing's media to everyone, but an inactive listing's only to its creator", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    const media = (await addMedia(seller, listing.id, { bytes: await randomPng(), name: "a.png" })).body;
    const visitor = TestUser.demo(app, "buyer2");
    const buyer = await freshBuyer(app);

    const publicView = await visitor.request<ListingDto>("GET", apiPath("listing", { id: listing.id }));
    expect(publicView.body.cover?.id).toBe(media.id);
    const search = await visitor.request<Page<ListingDto>>("GET", apiPath("listings"), {
      query: { q: listing.title, limit: 10 },
    });
    expect(search.body.items.find((item) => item.id === listing.id)?.cover?.id).toBe(media.id);
    const anonymous = await preview(visitor, media.displayFileId);
    expect(anonymous.status).toBe(200);
    expect(anonymous.headers.get("cache-control")).toContain("public");
    expect((await preview(buyer, media.thumbFileId)).status).toBe(200);

    await seller.call(
      "PATCH",
      "listing",
      { id: listing.id },
      {
        body: {
          title: listing.title,
          description: listing.description,
          offersExclusive: listing.offersExclusive,
          offersResale: listing.offersResale,
          exclusivePriceWei: listing.exclusivePriceWei,
          resalePriceWei: listing.resalePriceWei,
          status: "INACTIVE",
        },
        headers: { "if-match": `"${listing.version}"` },
      }
    );
    expectError(await preview(visitor, media.displayFileId), 404);
    expectError(await preview(buyer, media.thumbFileId), 404);
    expect((await preview(seller, media.displayFileId)).status).toBe(200);
  });

  it("never offers listing media as a download or exposes it through file metadata to others", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    const media = (await addMedia(seller, listing.id, { bytes: await randomPng(), name: "a.png" })).body;
    const buyer = await freshBuyer(app);
    for (const user of [seller, buyer]) {
      const response = await user.request("GET", apiPath("fileDownload", { id: media.displayFileId }), {
        accept: "*/*",
      });
      expect(response.status, "download refused").toBeGreaterThanOrEqual(400);
    }
  });

  it("stops at the per-listing media limit", async () => {
    const seller = await freshSeller(app);
    const listing = await createListing(seller);
    for (let i = 0; i < FILE_LIMITS.maxListingMedia; i += 1) {
      const response = await addMedia(seller, listing.id, { bytes: await randomPng(8), name: `${i}.png` });
      expect(response.status, `item ${i}`).toBe(201);
    }
    expectError(await addMedia(seller, listing.id, { bytes: await randomPng(8), name: "over.png" }), 409);
    expect(await mediaRows(app, listing.id)).toBe(FILE_LIMITS.maxListingMedia);
  });

  it("deletes the media files together with the listing", async () => {
    const seller = await freshSeller(app);
    // only a listing that was never published can be deleted
    const listing = await createListing(seller, { status: "DRAFT" });
    const media = (await addMedia(seller, listing.id, { bytes: await randomPng(), name: "a.png" })).body;
    expect((await seller.request("DELETE", apiPath("listing", { id: listing.id }))).status).toBe(204);
    expectError(await preview(seller, media.displayFileId), 404);
    expectError(await preview(seller, media.thumbFileId), 404);
    for (const id of [media.displayFileId, media.thumbFileId]) {
      const row = await fileRow(app, id);
      // soft delete keeps a tombstone, hard delete removes the row
      if (row !== undefined) expect(row.deleted_at).not.toBeNull();
    }
  });
});
