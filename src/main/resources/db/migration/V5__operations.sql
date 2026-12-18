CREATE TABLE brands (
 id VARCHAR(36) PRIMARY KEY, name VARCHAR(90) NOT NULL UNIQUE, description VARCHAR(500),
 logo VARCHAR(40), visible BOOLEAN NOT NULL, archived BOOLEAN NOT NULL, version BIGINT NOT NULL DEFAULT 0
);
ALTER TABLE products ADD COLUMN sku VARCHAR(64);
UPDATE products SET sku=CONCAT('CM-',id);
CREATE UNIQUE INDEX product_sku ON products(sku);
ALTER TABLE products ADD COLUMN barcode VARCHAR(64);
ALTER TABLE products ADD COLUMN details TEXT;
ALTER TABLE products ADD COLUMN brand_id VARCHAR(36);
ALTER TABLE products ADD CONSTRAINT product_brand FOREIGN KEY(brand_id) REFERENCES brands(id);
ALTER TABLE products ADD COLUMN original_price DECIMAL(12,2);
ALTER TABLE products ADD COLUMN cost DECIMAL(12,2);
ALTER TABLE products ADD COLUMN weight_grams DECIMAL(12,2);
ALTER TABLE products ADD COLUMN dimensions VARCHAR(100);
ALTER TABLE products ADD COLUMN threshold INT;
ALTER TABLE products ADD COLUMN publication VARCHAR(12) NOT NULL DEFAULT 'PUBLISHED';
ALTER TABLE products ADD COLUMN visible BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE products ADD COLUMN featured BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE products ADD COLUMN parent_id BIGINT;
ALTER TABLE products ADD CONSTRAINT variant_parent FOREIGN KEY(parent_id) REFERENCES products(id);
ALTER TABLE products ADD COLUMN combination VARCHAR(180);
ALTER TABLE products ADD COLUMN grouped BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE products ADD COLUMN enabled BOOLEAN NOT NULL DEFAULT TRUE;
CREATE UNIQUE INDEX variant_choice ON products(parent_id,combination);
CREATE INDEX product_listing ON products(publication,parent_id,brand_id,category_id);
CREATE INDEX stock_levels ON products(grouped,stock);
ALTER TABLE accounts ADD COLUMN registered_at TIMESTAMP(6) NULL;
ALTER TABLE shop_orders ADD COLUMN fulfillment VARCHAR(20) NOT NULL DEFAULT 'PENDING';
UPDATE shop_orders SET fulfillment='CONFIRMED' WHERE status='PAID';
ALTER TABLE order_items ADD COLUMN choice VARCHAR(180);
ALTER TABLE order_items ADD COLUMN sku VARCHAR(64);
ALTER TABLE order_items ADD COLUMN category_snapshot VARCHAR(60);
UPDATE order_items SET sku=(SELECT sku FROM products WHERE products.id=order_items.product_id),
 category_snapshot=(SELECT category FROM products WHERE products.id=order_items.product_id);
CREATE INDEX sales_period ON shop_orders(created_at,status);
CREATE INDEX customer_orders ON shop_orders(account_id,created_at);
CREATE INDEX item_sales ON order_items(product_id,order_id);
CREATE TABLE activity (
 id VARCHAR(36) PRIMARY KEY, happened TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 actor VARCHAR(190) NOT NULL, operation VARCHAR(60) NOT NULL, subject VARCHAR(120) NOT NULL,
 previous_value TEXT, new_value TEXT, reason VARCHAR(240)
);
CREATE INDEX events_by_subject ON activity(subject,happened);
CREATE INDEX recent_events ON activity(happened);
CREATE TABLE preferences (
 id INT PRIMARY KEY, name VARCHAR(80) NOT NULL, logo VARCHAR(40), description VARCHAR(500),
 contact VARCHAR(190), support VARCHAR(300), threshold INT NOT NULL, page_size INT NOT NULL,
 version BIGINT NOT NULL DEFAULT 0
);
INSERT INTO preferences(id,name,threshold,page_size) VALUES(1,'CartMint',5,24);
ALTER TABLE media ADD COLUMN filename VARCHAR(180);
ALTER TABLE media ADD COLUMN bytes_count BIGINT;
ALTER TABLE media ADD COLUMN retained BOOLEAN NOT NULL DEFAULT FALSE;
