-- KantorMobile: initial schema (PostgreSQL 16 or newer)
-- All money is virtual. Amounts use NUMERIC, never floating point.

CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           VARCHAR(254) NOT NULL,
  password_hash   VARCHAR(255) NOT NULL,
  display_name    VARCHAR(80)  NOT NULL,
  -- Version stamp: +1 for every committed change to this account.
  account_version BIGINT       NOT NULL DEFAULT 0 CHECK (account_version >= 0),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE sessions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  CHAR(64)    NOT NULL UNIQUE,      -- SHA-256 of the token, in hex
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE currencies (
  code CHAR(3)     PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$'),
  name VARCHAR(60) NOT NULL
);

CREATE TABLE wallets (
  user_id       UUID          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency_code CHAR(3)       NOT NULL REFERENCES currencies(code),
  balance       NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, currency_code)
);

-- One row for each attempt to read rates from the NBP API.
CREATE TABLE rate_syncs (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind        VARCHAR(10)  NOT NULL CHECK (kind IN ('CURRENT','HISTORY')),
  started_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  succeeded   BOOLEAN      NOT NULL DEFAULT false,
  error       VARCHAR(300)
);

CREATE TABLE exchange_rates (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  currency_code  CHAR(3)       NOT NULL REFERENCES currencies(code),
  sync_id        BIGINT        NOT NULL REFERENCES rate_syncs(id),
  table_no       VARCHAR(20)   NOT NULL,
  effective_date DATE          NOT NULL,
  bid            NUMERIC(12,6) NOT NULL CHECK (bid > 0),
  ask            NUMERIC(12,6) NOT NULL CHECK (ask >= bid),
  UNIQUE (currency_code, effective_date)
);

-- One row for each data-changing request that reached a final outcome.
CREATE TABLE operations (
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  operation_id  UUID        NOT NULL,           -- created by the mobile app
  request_hash  CHAR(64)    NOT NULL,           -- SHA-256 of the request content
  type          VARCHAR(4)  NOT NULL CHECK (type IN ('FUND','BUY','SELL')),
  status        VARCHAR(9)  NOT NULL CHECK (status IN ('COMPLETED','REJECTED')),
  reject_code   VARCHAR(40),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, operation_id),
  CHECK ((status = 'REJECTED') = (reject_code IS NOT NULL))
);

-- The ledger: one row for each completed operation.
CREATE TABLE transactions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID          NOT NULL,
  operation_id    UUID          NOT NULL,
  type            VARCHAR(4)    NOT NULL CHECK (type IN ('FUND','BUY','SELL')),
  currency_code   CHAR(3)       NOT NULL REFERENCES currencies(code),
  amount          NUMERIC(18,2) NOT NULL CHECK (amount > 0),
  pln_amount      NUMERIC(18,2) NOT NULL CHECK (pln_amount > 0),
  rate_id         BIGINT        REFERENCES exchange_rates(id),
  applied_rate    NUMERIC(12,6),
  account_version BIGINT        NOT NULL,       -- version after this change
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, operation_id)
    REFERENCES operations(user_id, operation_id) ON DELETE CASCADE,
  UNIQUE (user_id, operation_id),
  UNIQUE (user_id, account_version),
  CHECK (
    (type = 'FUND' AND currency_code = 'PLN' AND rate_id IS NULL
       AND applied_rate IS NULL AND amount = pln_amount)
    OR
    (type IN ('BUY','SELL') AND currency_code <> 'PLN' AND rate_id IS NOT NULL
       AND applied_rate IS NOT NULL)
  )
);

-- PLN plus the currencies of NBP table C that the app offers.
INSERT INTO currencies (code, name) VALUES
 ('PLN','Polish zloty'),('USD','US dollar'),('EUR','Euro'),('GBP','Pound sterling'),
 ('CHF','Swiss franc'),('CZK','Czech koruna'),('DKK','Danish krone'),('NOK','Norwegian krone'),
 ('SEK','Swedish krona'),('CAD','Canadian dollar'),('AUD','Australian dollar'),
 ('HUF','Hungarian forint'),('JPY','Japanese yen');
