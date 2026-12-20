CREATE TABLE categories (
 id BIGINT PRIMARY KEY, parent_id BIGINT, FOREIGN KEY(parent_id) REFERENCES categories(id),
 name VARCHAR(60) NOT NULL, position_index INTEGER NOT NULL DEFAULT 0,
 enabled BOOLEAN NOT NULL DEFAULT TRUE, archived BOOLEAN NOT NULL DEFAULT FALSE,
 featured BOOLEAN NOT NULL DEFAULT FALSE, image VARCHAR(40), banner VARCHAR(40), icon VARCHAR(40),
 definitions TEXT, version BIGINT NOT NULL DEFAULT 0,
 UNIQUE(parent_id,name)
);
CREATE INDEX category_listing ON categories(parent_id,position_index);
INSERT INTO categories(id,name)
 SELECT ROW_NUMBER() OVER (ORDER BY label), label FROM (SELECT DISTINCT category AS label FROM products) labels;
ALTER TABLE products ADD COLUMN category_id BIGINT;
ALTER TABLE products ADD CONSTRAINT product_category FOREIGN KEY(category_id) REFERENCES categories(id);
UPDATE products SET category_id=(SELECT id FROM categories WHERE categories.name=products.category);
CREATE INDEX category_products ON products(category_id,id);
ALTER TABLE products ADD COLUMN gallery TEXT;
ALTER TABLE products ADD COLUMN specs TEXT;

-- Serialize tree edits, media reclamation and assignments across instances.
CREATE TABLE catalog_state (id INTEGER PRIMARY KEY, next_id BIGINT NOT NULL);
INSERT INTO catalog_state SELECT 1, COALESCE(MAX(id),0)+1 FROM categories;
CREATE TABLE media (
 id VARCHAR(36) PRIMARY KEY, provider VARCHAR(80) NOT NULL,
 ready BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX media_cleanup ON media(created_at);
