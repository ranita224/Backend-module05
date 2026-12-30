CREATE TABLE customers (
  customer_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name   TEXT NOT NULL,
  phone       TEXT UNIQUE NOT NULL,
  area        TEXT NOT NULL
);

CREATE TABLE restaurants (
  restaurant_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          TEXT NOT NULL,
  area          TEXT NOT NULL
);

CREATE TABLE menu_items (
  menu_item_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  restaurant_id BIGINT NOT NULL REFERENCES restaurants(restaurant_id),
  item_name     TEXT NOT NULL,
  price_santim  INTEGER NOT NULL CHECK (price_santim > 0),
  is_available  BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE orders (
  order_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id   BIGINT NOT NULL REFERENCES customers(customer_id),
  restaurant_id BIGINT NOT NULL REFERENCES restaurants(restaurant_id),
  order_status  TEXT NOT NULL DEFAULT 'placed',
  placed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
  order_item_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id          BIGINT NOT NULL REFERENCES orders(order_id),
  menu_item_id      BIGINT NOT NULL REFERENCES menu_items(menu_item_id),
  quantity          INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_santim INTEGER NOT NULL CHECK (unit_price_santim > 0)
);

CREATE TABLE payments (
  payment_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id       BIGINT NOT NULL UNIQUE REFERENCES orders(order_id),
  amount_santim  INTEGER NOT NULL CHECK (amount_santim > 0),
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending'
);

INSERT INTO customers (full_name, phone, area) VALUES
  ('Abebe Kebede', '0911000001', 'Bole'),
  ('Hana Tadesse', '0911000002', 'Yeka');

INSERT INTO restaurants (name, area) VALUES
  ('Habesha Kitchen', 'Bole'),
  ('Pasta Corner', 'Yeka');

INSERT INTO menu_items (restaurant_id, item_name, price_santim) VALUES
  (1, 'Doro Wat', 25000),
  (1, 'Shiro', 12000),
  (2, 'Pasta', 18000);

INSERT INTO orders (customer_id, restaurant_id, order_status) VALUES
  (1, 1, 'placed'),
  (2, 2, 'preparing');

INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price_santim) VALUES
  (1, 1, 1, 25000),
  (1, 2, 2, 12000),
  (2, 3, 1, 18000);

INSERT INTO payments (order_id, amount_santim, payment_method, payment_status) VALUES
  (1, 49000, 'TeleBirr', 'paid');

INSERT INTO customers (full_name, phone, area) VALUES
  ('Meron Alemu', '0911000003', 'Kirkos');

INSERT INTO restaurants (name, area) VALUES
  ('Kitfo House', 'Kirkos'),
  ('Juice Stop', 'Bole');   
  
INSERT INTO menu_items (restaurant_id, item_name, price_santim) VALUES
  (3, 'Kitfo', 35000),
  (3, 'Ayib', 8000);

INSERT INTO orders (customer_id, restaurant_id) VALUES
  (3, 3);

INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price_santim) VALUES
  (3, 4, 2, 35000),
  (3, 5, 1, 8000);
