const express = require('express');
const session = require('express-session');
const multer = require('multer');
const path = require('path');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const db = require('./database');
require('dotenv').config();
const SESSION_SECRET = process.env.SESSION_SECRET || 'fallback-secret-key';

const app = express();
const PORT = 3000;
function getLocalIp() {
    const { networkInterfaces } = require('os');
    const nets = networkInterfaces();
    for (const name of Object.keys(nets)) {
        for (const net of nets[name]) {
            if (net.family === 'IPv4' && !net.internal && net.address.startsWith('192.168')) {
                return net.address;
            }
        }
    }
    return 'localhost';
}
// Konfigurimi i multer për ngarkimin e shumë fotove
const storage = multer.diskStorage({
    destination: function(req, file, cb) {
        cb(null, 'public/uploads/');
    },
    filename: function(req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage, limits: { fileSize: 5 * 1024 * 1024 } });

// Krijo dosjen e upload nëse nuk ekziston
const uploadDir = path.join(__dirname, 'public/uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));
app.use(session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: true,
    cookie: { 
        secure: process.env.NODE_ENV === 'production',
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 24 * 60 * 60 * 1000
    }
}));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

function isAdmin(req, res, next) {
    if (req.session.user && req.session.user.role === 'admin') {
        next();
    } else {
        res.redirect('/login');
    }
}

function isAuthenticated(req, res, next) {
    if (req.session.user) {
        next();
    } else {
        res.redirect('/login');
    }
}

// Inicializo shportën në session
app.use(function(req, res, next) {
    if (!req.session.cart) {
        req.session.cart = { items: [] };
    }
    next();
});

// ============ ROUTES PUBLIKE ============

app.get('/', async function(req, res) {
    try {
        const featuredProducts = await db.getFeaturedProducts();
        res.render('index', {
            user: req.session.user || null,
            products: featuredProducts
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim në server');
    }
});

app.get('/shop', async function(req, res) {
    try {
        const gender = req.query.gender || 'all';
        const category = req.query.category || 'all';
        const priceMin = req.query.price_min;
        const priceMax = req.query.price_max;
        let sizes = req.query.sizes;
        if (sizes && !Array.isArray(sizes)) sizes = [sizes];
        const products = await db.getProductsWithFilters(gender, category, priceMin, priceMax, sizes || []);
        let categories = await db.getCategoriesByGender(gender);
        if (gender === 'all') {
            const allProducts = await db.getAllProducts();
            categories = [...new Set(allProducts.map(p => p.category))];
        }
        categories = categories || [];
        res.render('shop', {
            user: req.session.user || null,
            products: products,
            selectedGender: gender,
            selectedCategory: category,
            categories: categories,
            priceMin: priceMin || '',
            priceMax: priceMax || '',
            selectedSizes: sizes || []
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim në server');
    }
});

app.get('/product/:id', async function(req, res) {
    try {
        const product = await db.getProductWithImages(req.params.id);
        if (!product) return res.status(404).send('Produkti nuk u gjet');
        const sizes = product.sizes ? product.sizes.split(',') : ['S', 'M', 'L', 'XL'];
        const viewers = Math.floor(Math.random() * 18) + 3;
        res.render('product', {
            user: req.session.user || null,
            product: product,
            sizes: sizes,
            viewers: viewers,
            PORT: PORT
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim në server');
    }
});

app.get('/login', function(req, res) {
    res.render('login', { error: null, user: null });
});

app.post('/login', async function(req, res) {
    const { username, password } = req.body;
    if (username === 'admin' && password === 'admin123') {
        req.session.user = { id: 1, username: 'admin', name: 'Administrator', role: 'admin' };
        return res.redirect('/admin/dashboard');
    }
    const user = await db.getUserByEmail(username);
    if (user && await bcrypt.compare(password, user.password)) {
        req.session.user = { id: user.id, username: user.email, name: user.name, role: user.role };
        return res.redirect('/');
    }
    res.render('login', { error: 'Email ose fjalëkalim i gabuar!', user: null });
});

app.get('/register', function(req, res) {
    res.render('register', { error: null, user: null });
});

app.post('/register', async function(req, res) {
    const { name, email, password, confirmPassword } = req.body;
    if (!name || !email || !password || !confirmPassword) {
        return res.render('register', { error: 'Të gjitha fushat janë të detyrueshme!', user: null });
    }
    if (password !== confirmPassword) {
        return res.render('register', { error: 'Fjalëkalimet nuk përputhen!', user: null });
    }
    if (password.length < 6) {
        return res.render('register', { error: 'Fjalëkalimi duhet të ketë të paktën 6 karaktere!', user: null });
    }
    const existing = await db.getUserByEmail(email);
    if (existing) {
        return res.render('register', { error: 'Ky email është përdorur tashmë!', user: null });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    await db.createCustomer(name, email, hashedPassword);
    res.redirect('/login');
});

app.get('/logout', function(req, res) {
    req.session.destroy();
    res.redirect('/');
});

app.get('/profile', isAuthenticated, async function(req, res) {
    if (req.session.user.role !== 'customer') return res.redirect('/admin/dashboard');
    try {
        const orders = await db.getOrdersByUserId(req.session.user.id);
        res.render('profile', { user: req.session.user, orders: orders });
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim në server');
    }
});

// ============ CART ROUTES ============

app.get('/cart', function(req, res) {
    res.render('cart', { user: req.session.user || null, cart: req.session.cart });
});

app.post('/cart/add', function(req, res) {
    const newItem = req.body;
    const cart = req.session.cart;
    let existingIndex = -1;
    for (let i = 0; i < cart.items.length; i++) {
        if (cart.items[i].id == newItem.id && cart.items[i].size === newItem.size) {
            existingIndex = i;
            break;
        }
    }
    if (existingIndex !== -1) {
        cart.items[existingIndex].quantity += newItem.quantity;
    } else {
        cart.items.push(newItem);
    }
    res.json({ success: true });
});

app.post('/cart/remove/:index', function(req, res) {
    const idx = parseInt(req.params.index);
    if (!isNaN(idx) && idx >= 0 && idx < req.session.cart.items.length) {
        req.session.cart.items.splice(idx, 1);
    }
    res.redirect('/cart');
});

// Përditëso sasinë e një artikulli në shportë
app.post('/cart/update/:index', function(req, res) {
    const idx = parseInt(req.params.index);
    const { quantity } = req.body;
    if (!isNaN(idx) && idx >= 0 && idx < req.session.cart.items.length && quantity > 0) {
        req.session.cart.items[idx].quantity = parseInt(quantity);
    }
    res.redirect('/cart');
});

app.get('/cart/checkout', function(req, res) {
    if (!req.session.cart.items.length) return res.redirect('/cart');
    res.render('checkout', { user: req.session.user || null, cart: req.session.cart, error: null });
});

app.post('/cart/checkout', async function(req, res) {
    const cart = req.session.cart;
    if (!cart.items.length) return res.redirect('/cart');
    const { name, phone, address } = req.body;
    if (!name || !phone || !address) {
        return res.render('checkout', { user: req.session.user, cart: cart, error: 'Të gjitha fushat janë të detyrueshme!' });
    }
    const orderItems = cart.items.map(item => ({
        id: item.id,
        name: item.name,
        price: item.price,
        quantity: item.quantity,
        size: item.size
    }));
    const total = orderItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const userId = req.session.user ? req.session.user.id : null;
    const orderId = await db.createOrder(userId, name, phone, address, orderItems, total);
    req.session.cart = { items: [] };
    res.render('order-confirmation', { user: req.session.user, orderId: orderId });
});

// ============ ADMIN ROUTES ============

app.get('/admin/dashboard', isAdmin, async function(req, res) {
    try {
        const totalProducts = await db.getTotalProducts();
        const totalOrders = await db.getTotalOrders();
        const recentOrders = await db.getRecentOrders();
        res.render('admin/dashboard', {
            user: req.session.user,
            stats: { totalProducts, totalOrders, recentOrders }
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim në server');
    }
});

app.get('/admin/products', isAdmin, async function(req, res) {
    try {
        const products = await db.getAllProducts();
        res.render('admin/products', { user: req.session.user, products: products });
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim në server');
    }
});

app.get('/admin/products/add', isAdmin, function(req, res) {
    const categories = ['Xhupa', 'Xhinsa', 'Bluza', 'Atlete', 'Fustane', 'Pantallona'];
    res.render('admin/edit-product', {
        user: req.session.user,
        product: null,
        categories: categories,
        isNew: true
    });
});

app.post('/admin/products/add', isAdmin, upload.array('images', 10), async function(req, res) {
    try {
        const { name, price, category, description, sizes, gender } = req.body;
        const productId = await db.addProduct(name, price, category, description, sizes, gender);
        if (req.files && req.files.length) {
            for (let i = 0; i < req.files.length; i++) {
                const imagePath = '/uploads/' + req.files[i].filename;
                const isMain = (i === 0);
                await db.addProductImage(productId, imagePath, isMain);
            }
        }
        res.redirect('/admin/products');
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim gjatë shtimit të produktit');
    }
});

app.get('/admin/products/edit/:id', isAdmin, async function(req, res) {
    try {
        const product = await db.getProductWithImages(req.params.id);
        if (!product) return res.status(404).send('Produkti nuk u gjet');
        const categories = ['Xhupa', 'Xhinsa', 'Bluza', 'Atlete', 'Fustane', 'Pantallona'];
        res.render('admin/edit-product', {
            user: req.session.user,
            product: product,
            categories: categories,
            isNew: false
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim në server');
    }
});

app.post('/admin/products/edit/:id', isAdmin, upload.array('images', 10), async function(req, res) {
    try {
        const { name, price, category, description, sizes, gender } = req.body;
        const productId = req.params.id;
        await db.updateProduct(productId, name, price, category, description, sizes, gender);
        if (req.files && req.files.length) {
            const existingImages = await db.getProductImages(productId);
            for (let i = 0; i < req.files.length; i++) {
                const imagePath = '/uploads/' + req.files[i].filename;
                const isMain = (existingImages.length === 0 && i === 0);
                await db.addProductImage(productId, imagePath, isMain);
            }
        }
        if (req.body.delete_images) {
            const deleteIds = req.body.delete_images.split(',');
            for (let id of deleteIds) {
                await db.deleteProductImage(id);
            }
        }
        res.redirect('/admin/products');
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim gjatë përditësimit të produktit');
    }
});

app.post('/admin/products/delete/:id', isAdmin, async function(req, res) {
    try {
        await db.deleteProduct(req.params.id);
        res.redirect('/admin/products');
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim gjatë fshirjes së produktit');
    }
});

app.get('/admin/orders', isAdmin, async function(req, res) {
    try {
        const orders = await db.getAllOrders();
        res.render('admin/orders', { user: req.session.user, orders: orders });
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim në server');
    }
});

app.post('/admin/orders/update/:id', isAdmin, async function(req, res) {
    try {
        const { status } = req.body;
        await db.updateOrderStatus(req.params.id, status);
        res.redirect('/admin/orders');
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim gjatë përditësimit të statusit');
    }
});
// Fshi një porosi (admin)
app.post('/admin/orders/delete/:id', isAdmin, async function(req, res) {
    try {
        await db.deleteOrder(req.params.id);
        res.redirect('/admin/orders');
    } catch (err) {
        console.error(err);
        res.status(500).send('Gabim gjatë fshirjes së porosisë');
    }
});

app.listen(PORT, '0.0.0.0', function() {
    console.log('✅ Serveri po ekzekutohet në http://localhost:' + PORT);
    console.log('📱 Në mobile, hapni: http://' + getLocalIp() + ':' + PORT);
});