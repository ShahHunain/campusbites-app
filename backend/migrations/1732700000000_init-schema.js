exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE users (
      id            SERIAL PRIMARY KEY,
      name          TEXT NOT NULL,
      email         TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

    CREATE TABLE menu_items (
      id          SERIAL PRIMARY KEY,
      name        TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category    TEXT NOT NULL,
      price       INTEGER NOT NULL CHECK (price >= 0),
      available   BOOLEAN NOT NULL DEFAULT true,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE orders (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users (id),
      status     TEXT NOT NULL DEFAULT 'placed'
                 CHECK (status IN ('placed', 'preparing', 'ready', 'collected', 'cancelled')),
      total      INTEGER NOT NULL CHECK (total >= 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX orders_user_created ON orders (user_id, created_at DESC);
    CREATE INDEX orders_status ON orders (status);

    CREATE TABLE order_items (
      id           SERIAL PRIMARY KEY,
      order_id     INTEGER NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
      menu_item_id INTEGER NOT NULL REFERENCES menu_items (id),
      name         TEXT NOT NULL,
      unit_price   INTEGER NOT NULL CHECK (unit_price >= 0),
      quantity     INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20)
    );
    CREATE INDEX order_items_order ON order_items (order_id);
  `);
};

exports.down = (pgm) => {
  pgm.sql('DROP TABLE order_items; DROP TABLE orders; DROP TABLE menu_items; DROP TABLE users;');
};
