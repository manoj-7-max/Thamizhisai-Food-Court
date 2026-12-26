-- Run in a dedicated, selected MySQL 8 database. Safe to rerun on this schema.
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(64) NOT NULL UNIQUE,
    role VARCHAR(16) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS categories (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS menu_items (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    description TEXT,
    price DECIMAL(10,2) NOT NULL,
    category_id INT UNSIGNED,
    image_url VARCHAR(1024),
    available TINYINT UNSIGNED NOT NULL DEFAULT 1,
    FOREIGN KEY (category_id) REFERENCES categories(id),
    INDEX menu_category_available (category_id, available)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS orders (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    table_number INT UNSIGNED,
    status VARCHAR(32) NOT NULL DEFAULT 'Preparing',
    total_price DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(32),
    customer_name VARCHAR(100),
    fulfillment VARCHAR(16) NOT NULL DEFAULT 'dine-in',
    contact_phone VARCHAR(16),
    delivery_address VARCHAR(500),
    guest_session CHAR(36) CHARACTER SET ascii COLLATE ascii_bin,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX order_guest_created (guest_session, created_at),
    INDEX order_status_created (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS order_items (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id INT UNSIGNED NOT NULL,
    menu_item_id INT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payments (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id INT UNSIGNED NOT NULL UNIQUE,
    table_number INT UNSIGNED,
    customer_name VARCHAR(100),
    items TEXT,
    total_price DECIMAL(12,2) NOT NULL,
    payment_method VARCHAR(32),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id),
    INDEX payment_date_method (created_at, payment_method)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS staff_sessions (
    token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    role VARCHAR(16) NOT NULL,
    expires_at BIGINT UNSIGNED NOT NULL,
    INDEX session_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS menu_images (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    content_type VARCHAR(32) NOT NULL,
    data MEDIUMBLOB NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO users (username, role)
VALUES ('admin', 'admin'), ('staff', 'staff'), ('kitchen', 'kitchen');

INSERT IGNORE INTO categories (name)
VALUES ('Tiffin'), ('Main Course'), ('Breads'), ('Bev & Dessert');

-- Sample menu entries. Use Admin to update prices and availability.
INSERT INTO menu_items (name, description, price, category_id)
SELECT seed.name, seed.description, seed.price, c.id
FROM (
    SELECT 'Idli (2 Pcs)' AS name, 'Steamed rice cakes with chutney and sambar' AS description, 40.00 AS price, 'Tiffin' AS category
    UNION ALL SELECT 'Masala Dosa' AS name, 'Crispy crepe filled with potato masala' AS description, 80.00 AS price, 'Tiffin' AS category
    UNION ALL SELECT 'Medhu Vada' AS name, 'Crispy lentil donuts (2 pcs)' AS description, 50.00 AS price, 'Tiffin' AS category
    UNION ALL SELECT 'Ven Pongal' AS name, 'Ghee tempered rice and lentils' AS description, 70.00 AS price, 'Tiffin' AS category
    UNION ALL SELECT 'Chicken Biryani' AS name, 'Chettinad style aromatic biryani' AS description, 220.00 AS price, 'Main Course' AS category
    UNION ALL SELECT 'Veg Meals' AS name, 'Full south indian meals with rice & sides' AS description, 150.00 AS price, 'Main Course' AS category
    UNION ALL SELECT 'Mutton Biryani' AS name, 'Seeraga samba mutton biryani' AS description, 320.00 AS price, 'Main Course' AS category
    UNION ALL SELECT 'Parotta' AS name, 'Flaky layered flatbread (2 pcs) with salna' AS description, 60.00 AS price, 'Breads' AS category
    UNION ALL SELECT 'Chapati' AS name, 'Whole wheat flatbread (2 pcs)' AS description, 50.00 AS price, 'Breads' AS category
    UNION ALL SELECT 'Filter Coffee' AS name, 'Authentic Kumbakonam degree coffee' AS description, 30.00 AS price, 'Bev & Dessert' AS category
    UNION ALL SELECT 'Masala Tea' AS name, 'Spiced tea' AS description, 25.00 AS price, 'Bev & Dessert' AS category
    UNION ALL SELECT 'Jigarthanda' AS name, 'Famous Madurai cooling drink' AS description, 100.00 AS price, 'Bev & Dessert' AS category
    UNION ALL SELECT 'Payasam' AS name, 'Sweet vermicelli pudding' AS description, 60.00 AS price, 'Bev & Dessert' AS category
) AS seed JOIN categories c ON c.name = seed.category
WHERE NOT EXISTS (SELECT 1 FROM menu_items m WHERE m.name = seed.name AND m.category_id = c.id);
