CREATE TABLE studio_models (
 id varchar(36) PRIMARY KEY, filename varchar(160) NOT NULL,
 bytes_count integer NOT NULL
);
ALTER TABLE products ADD COLUMN model_id varchar(36);
ALTER TABLE products ADD COLUMN studio varchar(2048);
ALTER TABLE products ADD CONSTRAINT fk_product_model FOREIGN KEY (model_id) REFERENCES studio_models(id);
CREATE INDEX idx_product_model ON products(model_id);
CREATE TABLE model_parts (
 model_id varchar(36) NOT NULL,
 seq integer NOT NULL, payload text NOT NULL, PRIMARY KEY(model_id,seq),
 FOREIGN KEY(model_id) REFERENCES studio_models(id) ON DELETE CASCADE
);
