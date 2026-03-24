const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const db = new sqlite3.Database(path.join(__dirname, 'shop.db'));

// Helper: siguron që kolona ekziston
function ensureColumnExists(table, column, type, defaultValue, callback) {
    db.all("PRAGMA table_info(" + table + ")", function(err, columns) {
        if (err) return callback(err);
        var exists = false;
        for (var i = 0; i < columns.length; i++) {
            if (columns[i].name === column) {
                exists = true;
                break;
            }
        }
        if (!exists) {
            var sql = "ALTER TABLE " + table + " ADD COLUMN " + column + " " + type + " DEFAULT '" + defaultValue + "'";
            db.run(sql, function(err) {
                if (err) console.error("Gabim gjatë shtimit të kolonës " + column + ":", err);
                else console.log("✅ Kolona " + column + " u shtua në tabelën " + table + ".");
                if (callback) callback(err);
            });
        } else {
            if (callback) callback(null);
        }
    });
}

// Helper: bashkangjit foton kryesore për çdo produkt
function attachMainImage(rows, callback) {
    if (!rows || rows.length === 0) {
        callback(null, rows);
        return;
    }
    var productIds = [];
    for (var i = 0; i < rows.length; i++) {
        productIds.push(rows[i].id);
    }
    var placeholders = '';
    for (var j = 0; j < productIds.length; j++) {
        if (j > 0) placeholders += ',';
        placeholders += '?';
    }
    var sql = 'SELECT product_id, image_path FROM product_images WHERE product_id IN (' + placeholders + ') ORDER BY is_main DESC, id ASC';
    db.all(sql, productIds, function(err, images) {
        if (err) {
            callback(err);
            return;
        }
        var mainImageMap = {};
        for (var k = 0; k < images.length; k++) {
            var img = images[k];
            if (!mainImageMap[img.product_id]) {
                mainImageMap[img.product_id] = img.image_path;
            }
        }
        for (var l = 0; l < rows.length; l++) {
            rows[l].main_image = mainImageMap[rows[l].id] || null;
        }
        callback(null, rows);
    });
}

db.serialize(function() {
    // Tabela e produkteve
    db.run("CREATE TABLE IF NOT EXISTS products (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT," +
        "name TEXT NOT NULL," +
        "price REAL NOT NULL," +
        "category TEXT NOT NULL," +
        "description TEXT," +
        "sizes TEXT DEFAULT 'S,M,L,XL'," +
        "gender TEXT DEFAULT 'unisex'," +
        "created_at DATETIME DEFAULT CURRENT_TIMESTAMP" +
    ")");

    // Tabela e fotove
    db.run("CREATE TABLE IF NOT EXISTS product_images (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT," +
        "product_id INTEGER NOT NULL," +
        "image_path TEXT NOT NULL," +
        "is_main INTEGER DEFAULT 0," +
        "created_at DATETIME DEFAULT CURRENT_TIMESTAMP," +
        "FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE" +
    ")");

    // Tabela e përdoruesve
    db.run("CREATE TABLE IF NOT EXISTS users (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT," +
        "email TEXT UNIQUE NOT NULL," +
        "password TEXT NOT NULL," +
        "name TEXT," +
        "role TEXT NOT NULL DEFAULT 'customer'," +
        "created_at DATETIME DEFAULT CURRENT_TIMESTAMP" +
    ")");

    // Tabela e porosive
    db.run("CREATE TABLE IF NOT EXISTS orders (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT," +
        "user_id INTEGER," +
        "customer_name TEXT NOT NULL," +
        "customer_phone TEXT NOT NULL," +
        "customer_address TEXT NOT NULL," +
        "items TEXT NOT NULL," +
        "total REAL NOT NULL," +
        "status TEXT DEFAULT 'pending'," +
        "created_at DATETIME DEFAULT CURRENT_TIMESTAMP," +
        "FOREIGN KEY (user_id) REFERENCES users(id)" +
    ")");

    // Siguro kolonat shtesë
    ensureColumnExists('products', 'gender', 'TEXT', 'unisex', function() {});
    ensureColumnExists('products', 'size_guide', 'TEXT', '', function() {});

    // Përditëso gjinitë e produkteve ekzistuese
    db.run("UPDATE products SET gender = 'men' WHERE category IN ('Xhupa', 'Xhinsa', 'Bluza', 'Atlete', 'Pantallona') AND (gender IS NULL OR gender = '')");
    db.run("UPDATE products SET gender = 'women' WHERE category = 'Fustane' AND (gender IS NULL OR gender = '')");
    db.run("UPDATE products SET gender = 'unisex' WHERE gender IS NULL OR gender = ''");

    // Shto produkte demo nëse nuk ka
    db.get("SELECT COUNT(*) as count FROM products", function(err, row) {
        if (err) return console.error(err);
        if (row.count === 0) {
            var demoProducts = [
                ['Xhupë Kapuç', 45.99, 'Xhupa', 'Xhupë kapuç me cilësi të lartë', 'S,M,L,XL', 'men'],
                ['Xhinse Slim', 55.99, 'Xhinsa', 'Xhinse slim fit', '28,30,32,34,36', 'men'],
                ['Bluzë Polo', 25.99, 'Bluza', 'Bluzë polo pambuku 100%', 'S,M,L,XL', 'men'],
                ['Atlete Sport', 75.99, 'Atlete', 'Atlete për vrapim', '36,37,38,39,40,41,42,43', 'men'],
                ['Fustan Veror', 49.99, 'Fustane', 'Fustan i lehtë me lule', 'XS,S,M,L', 'women'],
                ['Pantallona Chino', 39.99, 'Pantallona', 'Pantallona chino ngjyrë bezhë', '30,32,34,36', 'men'],
                ['Xhupë Sport', 42.99, 'Xhupa', 'Xhupë sportive me zinxhir', 'S,M,L,XL', 'women'],
                ['Xhinse Straight', 59.99, 'Xhinsa', 'Xhinse straight fit klasike', '28,30,32,34,36', 'women'],
                ['Bluzë Basic', 19.99, 'Bluza', 'Bluzë e thjeshtë pambuku', 'S,M,L,XL', 'women'],
                ['Atlete Casual', 65.99, 'Atlete', 'Atlete casual për çdo ditë', '36,37,38,39,40,41,42,43', 'women']
            ];
            var stmt = db.prepare("INSERT INTO products (name, price, category, description, sizes, gender) VALUES (?, ?, ?, ?, ?, ?)");
            for (var i = 0; i < demoProducts.length; i++) {
                stmt.run(demoProducts[i]);
            }
            stmt.finalize();
            console.log("✅ Produktet demo u shtuan");
        }
    });
});

// ==================== EKSPORTIMI I FUNKSIONEVE ====================

module.exports = {
    // ----- PRODUKTET (bazë) -----
    getAllProducts: function() {
        return new Promise(function(resolve, reject) {
            db.all("SELECT * FROM products ORDER BY id DESC", function(err, rows) {
                if (err) reject(err);
                else attachMainImage(rows, function(err, newRows) {
                    if (err) reject(err);
                    else resolve(newRows);
                });
            });
        });
    },
    getProductsByGenderAndCategory: function(gender, category) {
        return new Promise(function(resolve, reject) {
            var sql = "SELECT * FROM products WHERE 1=1";
            var params = [];
            if (gender && gender !== 'all') {
                sql += " AND gender = ?";
                params.push(gender);
            }
            if (category && category !== 'all') {
                sql += " AND category = ?";
                params.push(category);
            }
            sql += " ORDER BY id DESC";
            db.all(sql, params, function(err, rows) {
                if (err) reject(err);
                else attachMainImage(rows, function(err, newRows) {
                    if (err) reject(err);
                    else resolve(newRows);
                });
            });
        });
    },
    getCategoriesByGender: function(gender) {
        return new Promise(function(resolve, reject) {
            var sql = "SELECT DISTINCT category FROM products WHERE 1=1";
            var params = [];
            if (gender && gender !== 'all') {
                sql += " AND gender = ?";
                params.push(gender);
            }
            db.all(sql, params, function(err, rows) {
                if (err) reject(err);
                else {
                    var cats = [];
                    for (var i = 0; i < rows.length; i++) {
                        cats.push(rows[i].category);
                    }
                    resolve(cats);
                }
            });
        });
    },
    getProductById: function(id) {
        return new Promise(function(resolve, reject) {
            db.get("SELECT * FROM products WHERE id = ?", [id], function(err, row) {
                if (err) reject(err);
                else resolve(row);
            });
        });
    },
    getProductWithImages: function(id) {
        return new Promise(function(resolve, reject) {
            db.get("SELECT * FROM products WHERE id = ?", [id], function(err, product) {
                if (err) reject(err);
                if (!product) resolve(null);
                else {
                    db.all("SELECT * FROM product_images WHERE product_id = ? ORDER BY is_main DESC, id ASC", [id], function(err, images) {
                        if (err) reject(err);
                        else {
                            product.images = images || [];
                            resolve(product);
                        }
                    });
                }
            });
        });
    },
    addProduct: function(name, price, category, description, sizes, gender) {
        return new Promise(function(resolve, reject) {
            db.run("INSERT INTO products (name, price, category, description, sizes, gender) VALUES (?, ?, ?, ?, ?, ?)",
                [name, price, category, description, sizes, gender || 'unisex'], function(err) {
                    if (err) reject(err);
                    else resolve(this.lastID);
                });
        });
    },
    updateProduct: function(id, name, price, category, description, sizes, gender) {
        return new Promise(function(resolve, reject) {
            db.run("UPDATE products SET name = ?, price = ?, category = ?, description = ?, sizes = ?, gender = ? WHERE id = ?",
                [name, price, category, description, sizes, gender, id], function(err) {
                    if (err) reject(err);
                    else resolve(this.changes);
                });
        });
    },
    deleteProduct: function(id) {
        return new Promise(function(resolve, reject) {
            db.run("DELETE FROM products WHERE id = ?", [id], function(err) {
                if (err) reject(err);
                else resolve(this.changes);
            });
        });
    },
    getTotalProducts: function() {
        return new Promise(function(resolve, reject) {
            db.get("SELECT COUNT(*) as count FROM products", function(err, row) {
                if (err) reject(err);
                else resolve(row ? row.count : 0);
            });
        });
    },
    getFeaturedProducts: function() {
        return new Promise(function(resolve, reject) {
            db.all("SELECT * FROM products ORDER BY id DESC LIMIT 8", function(err, rows) {
                if (err) reject(err);
                else attachMainImage(rows, function(err, newRows) {
                    if (err) reject(err);
                    else resolve(newRows);
                });
            });
        });
    },

    // ----- FILTRIM I AVANCUAR -----
    getProductsWithFilters: function(gender, category, priceMin, priceMax, sizesArray) {
        return new Promise(function(resolve, reject) {
            var sql = "SELECT * FROM products WHERE 1=1";
            var params = [];

            if (gender && gender !== 'all') {
                sql += " AND gender = ?";
                params.push(gender);
            }
            if (category && category !== 'all') {
                sql += " AND category = ?";
                params.push(category);
            }
            if (priceMin !== undefined && priceMin !== '') {
                sql += " AND price >= ?";
                params.push(parseFloat(priceMin));
            }
            if (priceMax !== undefined && priceMax !== '') {
                sql += " AND price <= ?";
                params.push(parseFloat(priceMax));
            }
            if (sizesArray && sizesArray.length > 0) {
                var sizeConditions = [];
                for (var i = 0; i < sizesArray.length; i++) {
                    var size = sizesArray[i];
                    sizeConditions.push("(',' || sizes || ',' LIKE '%,' || ? || ',%')");
                    params.push(size);
                }
                sql += " AND (" + sizeConditions.join(" OR ") + ")";
            }
            sql += " ORDER BY id DESC";
            db.all(sql, params, function(err, rows) {
                if (err) reject(err);
                else attachMainImage(rows, function(err, newRows) {
                    if (err) reject(err);
                    else resolve(newRows);
                });
            });
        });
    },

    // ----- FOTOT E PRODUKTEVE -----
    getProductImages: function(productId) {
        return new Promise(function(resolve, reject) {
            db.all("SELECT * FROM product_images WHERE product_id = ? ORDER BY is_main DESC, id ASC", [productId], function(err, rows) {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });
    },
    addProductImage: function(productId, imagePath, isMain) {
        return new Promise(function(resolve, reject) {
            db.run("INSERT INTO product_images (product_id, image_path, is_main) VALUES (?, ?, ?)",
                [productId, imagePath, isMain ? 1 : 0], function(err) {
                    if (err) reject(err);
                    else resolve(this.lastID);
                });
        });
    },
    deleteProductImage: function(imageId) {
        return new Promise(function(resolve, reject) {
            db.run("DELETE FROM product_images WHERE id = ?", [imageId], function(err) {
                if (err) reject(err);
                else resolve(this.changes);
            });
        });
    },
    deleteAllProductImages: function(productId) {
        return new Promise(function(resolve, reject) {
            db.run("DELETE FROM product_images WHERE product_id = ?", [productId], function(err) {
                if (err) reject(err);
                else resolve(this.changes);
            });
        });
    },
    getMainProductImage: function(productId) {
        return new Promise(function(resolve, reject) {
            db.get("SELECT image_path FROM product_images WHERE product_id = ? AND is_main = 1", [productId], function(err, row) {
                if (err) reject(err);
                else resolve(row ? row.image_path : null);
            });
        });
    },

    // ----- POROSITË -----
    createOrder: function(userId, name, phone, address, items, total) {
        return new Promise(function(resolve, reject) {
            db.run("INSERT INTO orders (user_id, customer_name, customer_phone, customer_address, items, total) VALUES (?, ?, ?, ?, ?, ?)",
                [userId, name, phone, address, JSON.stringify(items), total], function(err) {
                    if (err) reject(err);
                    else resolve(this.lastID);
                });
        });
    },
    getOrdersByUserId: function(userId) {
        return new Promise(function(resolve, reject) {
            db.all("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC", [userId], function(err, rows) {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });
    },
    getAllOrders: function() {
        return new Promise(function(resolve, reject) {
            db.all("SELECT * FROM orders ORDER BY created_at DESC", function(err, rows) {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });
    },
    getTotalOrders: function() {
        return new Promise(function(resolve, reject) {
            db.get("SELECT COUNT(*) as count FROM orders", function(err, row) {
                if (err) reject(err);
                else resolve(row ? row.count : 0);
            });
        });
    },
    getRecentOrders: function() {
        return new Promise(function(resolve, reject) {
            db.all("SELECT * FROM orders ORDER BY created_at DESC LIMIT 5", function(err, rows) {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });
    },
    updateOrderStatus: function(id, status) {
        return new Promise(function(resolve, reject) {
            db.run("UPDATE orders SET status = ? WHERE id = ?", [status, id], function(err) {
                if (err) reject(err);
                else resolve(this.changes);
            });
        });
    },
    // Fshi një porosi
deleteOrder: function(id) {
    return new Promise(function(resolve, reject) {
        db.run("DELETE FROM orders WHERE id = ?", [id], function(err) {
            if (err) reject(err);
            else resolve(this.changes);
        });
    });
},

    // ----- PËRDORUESIT -----
    getUserByEmail: function(email) {
        return new Promise(function(resolve, reject) {
            db.get("SELECT * FROM users WHERE email = ?", [email], function(err, row) {
                if (err) reject(err);
                else resolve(row);
            });
        });
    },
    createCustomer: function(name, email, hashedPassword) {
        return new Promise(function(resolve, reject) {
            db.run("INSERT INTO users (email, password, name, role) VALUES (?, ?, ?, ?)",
                [email, hashedPassword, name, 'customer'], function(err) {
                    if (err) reject(err);
                    else resolve(this.lastID);
                });
        });
    }
};