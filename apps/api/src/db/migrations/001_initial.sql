-- delete cascades whole namespace, used by demo:reset
CREATE TABLE deployments (
  deployment_id      text PRIMARY KEY CHECK (deployment_id ~ '^0x[0-9a-f]{64}$'),
  manifest           jsonb NOT NULL,
  active             boolean NOT NULL DEFAULT true,
  chain_id           integer NOT NULL,
  contract_address   text NOT NULL,
  deployment_block   bigint NOT NULL,
  cursor_block       bigint NOT NULL,
  cursor_block_hash  text NOT NULL,
  cursor_block_time  bigint NOT NULL DEFAULT 0,
  halted_reason      text,
  key_check          text NOT NULL,
  storage_used_bytes bigint NOT NULL DEFAULT 0 CHECK (storage_used_bytes >= 0),
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX deployments_one_active ON deployments (active) WHERE active;

CREATE TABLE users (
  id            uuid PRIMARY KEY,
  deployment_id text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  wallet        text NOT NULL CHECK (wallet ~ '^0x[0-9a-f]{40}$'),
  is_moderator  boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deployment_id, wallet)
);

CREATE TABLE profiles (
  user_id       uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  display_name  text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 60),
  bio           text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 1000),
  legal_name    text CHECK (char_length(legal_name) <= 200),
  country       text CHECK (char_length(country) <= 100),
  contact_email text CHECK (char_length(contact_email) <= 254),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE auth_challenges (
  id            uuid PRIMARY KEY,
  deployment_id text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  wallet        text NOT NULL,
  nonce_hash    text NOT NULL,
  message       text NOT NULL,
  binding_hash  text NOT NULL,
  origin        text NOT NULL,
  chain_id      integer NOT NULL,
  attempts      integer NOT NULL DEFAULT 0,
  expires_at    timestamptz NOT NULL,
  consumed_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id            uuid PRIMARY KEY,
  deployment_id text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  wallet        text NOT NULL,
  token_hash    text NOT NULL UNIQUE,
  csrf_secret   text NOT NULL,
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE commission_listings (
  id                  uuid PRIMARY KEY,
  deployment_id       text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  creator_wallet      text NOT NULL,
  title               text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  description         text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 4000),
  offers_exclusive    boolean NOT NULL,
  offers_resale       boolean NOT NULL,
  exclusive_price_wei numeric(39, 0) CHECK (exclusive_price_wei > 0),
  resale_price_wei    numeric(39, 0) CHECK (resale_price_wei > 0),
  status              text NOT NULL CHECK (status IN ('DRAFT', 'ACTIVE', 'INACTIVE')),
  was_published       boolean NOT NULL DEFAULT false,
  hidden              boolean NOT NULL DEFAULT false,
  version             integer NOT NULL DEFAULT 1,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz,
  CHECK (offers_exclusive OR offers_resale)
);
CREATE INDEX commission_listings_public ON commission_listings (deployment_id, created_at DESC, id);

CREATE TABLE orders (
  id                   uuid PRIMARY KEY,
  deployment_id        text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  request_id           text NOT NULL,
  order_key            text NOT NULL,
  buyer_wallet         text NOT NULL,
  seller_wallet        text NOT NULL,
  listing_id           uuid REFERENCES commission_listings,
  listing_version      integer,
  listing_snapshot     jsonb,
  licence_mode         text NOT NULL CHECK (licence_mode IN ('EXCLUSIVE', 'RESALE_PERMITTED')),
  brief_canonical      text,
  brief_hash           text,
  accepted_arbitrators text[] NOT NULL DEFAULT '{}',
  request_state        text NOT NULL CHECK (request_state IN ('REQUESTED', 'OFFERED', 'REJECTED', 'CANCELLED', 'EXPIRED')),
  reject_reason        text,
  version              integer NOT NULL DEFAULT 1,
  metadata_available   boolean NOT NULL DEFAULT true,
  created_at           timestamptz NOT NULL DEFAULT now(),
  expires_at           timestamptz NOT NULL,
  deleted_at           timestamptz,
  -- chain projection, indexer writes only
  invalidated          boolean NOT NULL DEFAULT false,
  chain_state          text CHECK (chain_state IN ('FUNDED', 'SUBMITTED', 'DISPUTED', 'SETTLED')),
  price_wei            numeric(39, 0),
  arbitrator_wallet    text,
  funded_at            bigint,
  delivery_deadline    bigint,
  review_duration      bigint,
  arbitration_duration bigint,
  review_deadline      bigint,
  arbitration_deadline bigint,
  content_hash         text,
  manifest_hash        text,
  reason_hash          text,
  resolution_hash      text,
  outcome              text,
  buyer_refund_wei     numeric(39, 0),
  seller_credit_wei    numeric(39, 0),
  fee_wei              numeric(39, 0),
  licence_granted      boolean NOT NULL DEFAULT false,
  deposit_wei          numeric(39, 0),
  deposit_recipient    text,
  settled_at           bigint,
  product_published    boolean NOT NULL DEFAULT false,
  dispute_opened       boolean NOT NULL DEFAULT false,
  CHECK (buyer_wallet <> seller_wallet),
  UNIQUE (deployment_id, order_key),
  UNIQUE (deployment_id, request_id)
);
CREATE INDEX orders_buyer ON orders (deployment_id, buyer_wallet, created_at DESC);
CREATE INDEX orders_seller ON orders (deployment_id, seller_wallet, created_at DESC);
CREATE INDEX orders_arbitrator ON orders (deployment_id, arbitrator_wallet) WHERE dispute_opened;

CREATE TABLE offers (
  id                       uuid PRIMARY KEY,
  deployment_id            text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  order_id                 uuid NOT NULL UNIQUE REFERENCES orders ON DELETE CASCADE,
  offer_hash               text NOT NULL,
  terms                    jsonb NOT NULL,
  buyer_details_canonical  text NOT NULL,
  buyer_details_hash       text NOT NULL,
  seller_details_canonical text NOT NULL,
  seller_details_hash      text NOT NULL,
  party_details_hash       text NOT NULL,
  created_at               timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE offer_signatures (
  offer_id   uuid NOT NULL REFERENCES offers ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('BUYER', 'SELLER')),
  signer     text NOT NULL,
  signature  text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (offer_id, role)
);

CREATE TABLE files (
  id                uuid PRIMARY KEY,
  deployment_id     text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  owner_wallet      text NOT NULL,
  purpose           text NOT NULL CHECK (purpose IN ('FINAL', 'PREVIEW', 'EVIDENCE')),
  storage_name      text NOT NULL,
  original_name     text NOT NULL,
  mime              text NOT NULL,
  size_bytes        bigint NOT NULL CHECK (size_bytes >= 0),
  stored_bytes      bigint NOT NULL CHECK (stored_bytes >= 0),
  plaintext_sha256  text NOT NULL,
  ciphertext_sha256 text,
  iv                text,
  auth_tag          text,
  wrapped_key       text,
  checks            jsonb NOT NULL DEFAULT '[]',
  created_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz
);

CREATE TABLE artifact_manifests (
  id              uuid PRIMARY KEY,
  deployment_id   text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  manifest_hash   text NOT NULL,
  canonical       text NOT NULL,
  final_file_id   uuid NOT NULL REFERENCES files,
  preview_file_id uuid REFERENCES files,
  resource_key    text NOT NULL,
  creator_wallet  text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deployment_id, manifest_hash)
);

CREATE TABLE deliveries (
  id              uuid PRIMARY KEY,
  deployment_id   text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  order_id        uuid NOT NULL REFERENCES orders ON DELETE CASCADE,
  uploader_wallet text NOT NULL,
  final_file_id   uuid NOT NULL REFERENCES files,
  preview_file_id uuid REFERENCES files,
  manifest_id     uuid NOT NULL REFERENCES artifact_manifests,
  content_hash    text NOT NULL,
  manifest_hash   text NOT NULL,
  submitted       boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);
-- one confirmed delivery per order
CREATE UNIQUE INDEX deliveries_one_submitted ON deliveries (order_id) WHERE submitted;

CREATE TABLE disputes (
  id                   uuid PRIMARY KEY,
  deployment_id        text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  order_id             uuid NOT NULL UNIQUE REFERENCES orders ON DELETE CASCADE,
  opener_wallet        text NOT NULL,
  reason               text,
  reason_canonical     text,
  reason_hash          text NOT NULL,
  status               text NOT NULL CHECK (status IN ('DRAFT', 'ACTIVE', 'RESOLVED', 'TIMED_OUT', 'ABANDONED')),
  opened_at            bigint,
  arbitration_deadline bigint,
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE evidence (
  id            uuid PRIMARY KEY,
  deployment_id text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  dispute_id    uuid NOT NULL REFERENCES disputes ON DELETE CASCADE,
  author_wallet text NOT NULL,
  body          text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  file_id       uuid REFERENCES files,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE dispute_resolutions (
  id                uuid PRIMARY KEY,
  deployment_id     text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  dispute_id        uuid NOT NULL REFERENCES disputes ON DELETE CASCADE,
  arbitrator_wallet text NOT NULL,
  canonical         text NOT NULL,
  resolution_hash   text NOT NULL,
  buyer_refund_wei  numeric(39, 0) NOT NULL,
  grant_licence     boolean NOT NULL,
  reason            text NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (dispute_id, resolution_hash)
);

CREATE TABLE products (
  id                uuid PRIMARY KEY,
  deployment_id     text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  creator_wallet    text NOT NULL,
  source_type       text NOT NULL CHECK (source_type IN ('READY', 'COMMISSION')),
  source_order_id   uuid REFERENCES orders,
  title             text NOT NULL,
  description       text NOT NULL,
  price_wei         numeric(39, 0) NOT NULL CHECK (price_wei > 0),
  final_file_id     uuid REFERENCES files,
  preview_file_id   uuid REFERENCES files,
  version           integer NOT NULL DEFAULT 1,
  status            text NOT NULL CHECK (status IN ('DRAFT', 'PUBLISHED')),
  chain_product_id  text NOT NULL,
  product_key       text NOT NULL,
  metadata_available boolean NOT NULL DEFAULT true,
  -- chain projection, indexer writes only
  active            boolean NOT NULL DEFAULT false,
  content_hash      text,
  preview_hash      text,
  manifest_hash     text,
  metadata_hash     text,
  source_order_key  text,
  snapshot_id       uuid,
  published_at      bigint,
  hidden            boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  UNIQUE (deployment_id, product_key)
);

CREATE TABLE product_snapshots (
  id                 uuid PRIMARY KEY,
  deployment_id      text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  product_id         uuid NOT NULL REFERENCES products ON DELETE CASCADE,
  title              text NOT NULL,
  description        text NOT NULL,
  metadata_canonical text NOT NULL,
  metadata_hash      text NOT NULL,
  manifest_id        uuid NOT NULL REFERENCES artifact_manifests,
  manifest_hash      text NOT NULL,
  final_file_id      uuid NOT NULL REFERENCES files,
  preview_file_id    uuid REFERENCES files,
  terms              jsonb NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, metadata_hash, manifest_hash)
);

CREATE TABLE licences (
  id              uuid PRIMARY KEY,
  deployment_id   text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('ORDER', 'PRODUCT')),
  resource_key    text NOT NULL,
  licensee_wallet text NOT NULL,
  template_hash   text NOT NULL,
  tx_hash         text NOT NULL,
  granted_at      bigint NOT NULL,
  UNIQUE (deployment_id, kind, resource_key, licensee_wallet)
);

CREATE TABLE purchases (
  id                uuid PRIMARY KEY,
  deployment_id     text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  product_key       text NOT NULL,
  purchaser_wallet  text NOT NULL,
  price_wei         numeric(39, 0) NOT NULL,
  seller_credit_wei numeric(39, 0) NOT NULL,
  fee_wei           numeric(39, 0) NOT NULL,
  tx_hash           text NOT NULL,
  log_index         integer NOT NULL,
  purchased_at      bigint NOT NULL,
  UNIQUE (deployment_id, tx_hash, log_index)
);

CREATE TABLE credits (
  deployment_id text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  wallet        text NOT NULL,
  credited_wei  numeric(78, 0) NOT NULL DEFAULT 0,
  withdrawn_wei numeric(78, 0) NOT NULL DEFAULT 0,
  PRIMARY KEY (deployment_id, wallet)
);

CREATE TABLE reviews (
  id            uuid PRIMARY KEY,
  deployment_id text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  order_id      uuid NOT NULL UNIQUE REFERENCES orders ON DELETE CASCADE,
  buyer_wallet  text NOT NULL,
  seller_wallet text NOT NULL,
  rating        integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body          text NOT NULL CHECK (char_length(body) <= 2000),
  outcome       text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (buyer_wallet <> seller_wallet)
);

CREATE TABLE reports (
  id              uuid PRIMARY KEY,
  deployment_id   text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  reporter_wallet text,
  target_type     text NOT NULL CHECK (target_type IN ('LISTING', 'PRODUCT')),
  target_id       uuid NOT NULL,
  category        text NOT NULL,
  reason          text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  status          text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACTIONED')),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE moderation_actions (
  id            uuid PRIMARY KEY,
  deployment_id text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  actor_wallet  text NOT NULL,
  target_type   text NOT NULL CHECK (target_type IN ('LISTING', 'PRODUCT')),
  target_id     uuid NOT NULL,
  action        text NOT NULL CHECK (action IN ('HIDE', 'UNHIDE')),
  reason        text NOT NULL,
  report_id     uuid REFERENCES reports,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE chain_events (
  deployment_id text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  tx_hash       text NOT NULL,
  log_index     integer NOT NULL,
  block_number  bigint NOT NULL,
  block_hash    text NOT NULL,
  block_time    bigint NOT NULL,
  name          text NOT NULL,
  args          jsonb NOT NULL,
  resource_key  text,
  PRIMARY KEY (deployment_id, tx_hash, log_index)
);
CREATE INDEX chain_events_resource ON chain_events (deployment_id, resource_key, block_number, log_index);

CREATE TABLE idempotency_keys (
  deployment_id  text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  wallet         text NOT NULL,
  route          text NOT NULL,
  key            text NOT NULL,
  request_digest text NOT NULL,
  status         integer NOT NULL,
  response       jsonb NOT NULL,
  expires_at     timestamptz NOT NULL,
  PRIMARY KEY (deployment_id, wallet, route, key)
);

CREATE TABLE upload_events (
  deployment_id text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  wallet        text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX upload_events_wallet ON upload_events (deployment_id, wallet, created_at);
