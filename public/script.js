const API = '/api';
let currentUser = null;
let products = [];
let cart = [];
let myChart = null;
let currentCategory = 'All'; // NEW: Track selected category

// --- AUTHENTICATION ---
async function login() {
    const u = document.getElementById('username').value;
    const p = document.getElementById('password').value;
    if (!u || !p) return;

    try {
        const res = await fetch(`${API}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: u, password: p })
        });
        const data = await res.json();

        if (data.success) {
            currentUser = data;
            localStorage.setItem('pos_user', JSON.stringify(data));
            document.getElementById('login-screen').style.display = 'none';
            if (data.role === 'admin') loadAdminDashboard();
            else loadSellerDashboard();
        } else {
            document.getElementById('error-msg').innerText = "❌ " + data.message;
        }
    } catch (e) { alert("Cannot connect to server."); }
}

function logout() {
    localStorage.removeItem('pos_user');
    location.reload();
}

// --- SELLER LOGIC ---
function loadSellerDashboard() {
    document.getElementById('seller-layout').classList.add('active-layout');
    document.getElementById('cashier-name').innerText = currentUser.username;
    refreshData();
    setTimeout(() => document.getElementById('search-bar').focus(), 500);
}

async function refreshData() {
    const res = await fetch(`${API}/products`);
    products = await res.json();
    renderCategoryButtons(); // NEW: Create buttons
    renderPOS();
}

// NEW: Function to create category buttons automatically
function renderCategoryButtons() {
    const container = document.getElementById('category-filters');
    // Get unique categories
    const categories = ['All', ...new Set(products.map(p => p.category || 'Others'))];

    container.innerHTML = categories.map(cat => `
        <button onclick="filterCategory('${cat}')" 
        style="padding:8px 15px; border:none; border-radius:20px; cursor:pointer; 
        background:${currentCategory === cat ? 'var(--primary)' : '#eee'}; 
        color:${currentCategory === cat ? 'white' : '#333'}; font-weight:bold;">
        ${cat}
        </button>
    `).join('');
}

function filterCategory(cat) {
    currentCategory = cat;
    renderCategoryButtons(); // Re-render to update active color
    renderPOS();
}

function renderPOS() {
    const grid = document.getElementById('product-grid');
    const search = document.getElementById('search-bar').value.toLowerCase();
    grid.innerHTML = '';

    products.filter(p => {
        // FILTER: Check both Search text AND Category
        const matchSearch = p.name.toLowerCase().includes(search);
        const matchCat = currentCategory === 'All' || (p.category || 'Others') === currentCategory;
        return matchSearch && matchCat;
    }).forEach(p => {
        const isOutOfStock = p.stock <= 0;
        const priceNum = parseFloat(p.price);

        const card = document.createElement('div');
        card.className = `product-card ${isOutOfStock ? 'out-of-stock' : ''}`;
        card.innerHTML = `
            <h3 style="margin:5px 0;">${p.name}</h3>
            <small style="color:#777; font-size:0.8em;">${p.category || 'Others'}</small>
            <div class="price-tag">₱${priceNum.toFixed(2)}</div>
            <div class="stock-tag">${isOutOfStock ? 'Out of Stock' : 'Stock: ' + p.stock}</div>
        `;
        if (!isOutOfStock) card.onclick = () => addToCart({ ...p, price: priceNum });
        grid.appendChild(card);
    });
}

// --- BARCODE SCANNER ---
function checkScanner(event) {
    if (event.key === 'Enter') {
        const searchVal = document.getElementById('search-bar').value.toLowerCase();
        // NOTE: Scanner searches ALL products, ignoring current category filter
        const visibleProducts = products.filter(p => p.name.toLowerCase().includes(searchVal));

        if (visibleProducts.length > 0) {
            const topItem = visibleProducts[0];
            const priceNum = parseFloat(topItem.price);
            addToCart({ ...topItem, price: priceNum });
            document.getElementById('search-bar').value = '';
            renderPOS();
        }
    }
}

function addToCart(p) {
    const existing = cart.find(c => c.id === p.id);
    if (existing) {
        if (existing.qty < p.stock) existing.qty++;
        else alert("Not enough stock available!");
    } else {
        cart.push({ ...p, qty: 1 });
    }
    renderCart();
    document.getElementById('search-bar').focus();
}

function renderCart() {
    const list = document.getElementById('cart-list');
    list.innerHTML = '';
    let total = 0;

    if (cart.length === 0) list.innerHTML = '<div style="text-align:center; padding:20px; color:#999;">Cart is empty</div>';

    cart.forEach((item, idx) => {
        total += item.price * item.qty;
        const div = document.createElement('div');
        div.className = 'cart-item';
        div.innerHTML = `
            <div>
                <div style="font-weight:bold;">${item.name}</div>
                <small>₱${item.price} x ${item.qty}</small>
            </div>
            <div style="display:flex; align-items:center;">
                <span style="font-weight:bold; margin-right:10px;">₱${(item.price * item.qty).toFixed(2)}</span>
                <button class="action-btn btn-red" onclick="removeFromCart(${idx})">×</button>
            </div>
        `;
        list.appendChild(div);
    });
    document.getElementById('total-price').innerText = `₱${total.toFixed(2)}`;
}

function removeFromCart(idx) {
    cart.splice(idx, 1);
    renderCart();
}

async function processPayment() {
    if (cart.length === 0) return alert("Please add items to cart first.");
    const total = cart.reduce((sum, i) => sum + (i.price * i.qty), 0);
    const cashInput = document.getElementById('cash-tendered');
    const cash = parseFloat(cashInput.value);

    if (isNaN(cash) || cash < total) return alert(`Insufficient Cash! Need ₱${(total - (cash || 0)).toFixed(2)} more.`);

    const change = cash - total;

    try {
        const res = await fetch(`${API}/checkout`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cart, cashier: currentUser.username })
        });
        const data = await res.json();

        if (data.success) {
            if (confirm(`Payment Success!\nChange: ₱${change.toFixed(2)}\n\nClick OK to Print Receipt.`)) {
                printReceipt(cart, total, cash, change, currentUser.username);
            }
            cart = [];
            cashInput.value = '';
            renderCart();
            refreshData();
            document.getElementById('search-bar').focus();
        } else {
            alert("Transaction Failed: " + data.error);
        }
    } catch (e) { alert("Network Error"); }
}

function printReceipt(items, total, cash, change, cashier) {
    const receiptItems = document.getElementById('receipt-items');
    receiptItems.innerHTML = items.map(i =>
        `<div style="display:flex; justify-content:space-between; margin-bottom:5px;">
            <span>${i.name} (x${i.qty})</span>
            <span>₱${(i.price * i.qty).toFixed(2)}</span>
        </div>`
    ).join('');

    document.getElementById('receipt-total').innerText = `₱${total.toFixed(2)}`;
    document.getElementById('receipt-cash').innerText = `₱${cash.toFixed(2)}`;
    document.getElementById('receipt-change').innerText = `₱${change.toFixed(2)}`;
    document.getElementById('receipt-date').innerText = new Date().toLocaleString();
    document.getElementById('receipt-cashier').innerText = cashier;
    window.print();
}

// --- ADMIN LOGIC ---
function loadAdminDashboard() {
    document.getElementById('admin-layout').classList.add('active-layout');
    loadInventory();
}

function showAdminTab(tabName) {
    document.querySelectorAll('.admin-tab').forEach(t => t.style.display = 'none');
    document.querySelectorAll('.menu-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(`tab-${tabName}`).style.display = 'block';

    const btnMap = { 'inventory': 0, 'sales': 1, 'users': 2 };
    document.querySelectorAll('.menu-btn')[btnMap[tabName]].classList.add('active');

    if (tabName === 'inventory') loadInventory();
    if (tabName === 'sales') loadSales();
    if (tabName === 'users') loadUsers();
}

async function loadInventory() {
    try {
        const res = await fetch(`${API}/products`);
        const data = await res.json();
        const tbody = document.querySelector('#inventory-table tbody');

        tbody.innerHTML = data.map(p => {
            const priceNum = parseFloat(p.price);
            return `
            <tr>
                <td style="font-weight:bold;">${p.name} <br> <small style="color:#888">${p.category || '-'}</small></td>
                <td>₱${priceNum.toFixed(2)}</td>
                <td>
                    <span style="padding:4px 8px; border-radius:4px; background:${p.stock < 5 ? '#ffdad9' : '#d4edda'}; color:${p.stock < 5 ? 'red' : 'green'};">
                        ${p.stock}
                    </span>
                </td>
                <td>
                    <button class="action-btn btn-blue" onclick="editProduct(${p.id}, '${p.name}', ${priceNum}, ${p.stock}, '${p.category}')">Edit</button>
                    <button class="action-btn btn-red" onclick="deleteProduct(${p.id})">Delete</button>
                </td>
            </tr>`;
        }).join('');
    } catch (e) { console.error("Error loading inventory:", e); }
}

async function saveProduct() {
    const id = document.getElementById('edit-id').value;
    const nameInput = document.getElementById('prod-name').value;
    const priceInput = document.getElementById('prod-price').value;
    const stockInput = document.getElementById('prod-stock').value;
    // NEW: Capture Category
    const categoryInput = document.getElementById('prod-category').value || 'Others';

    if (!nameInput || !priceInput || !stockInput) return alert("⚠️ Please fill in Name, Price, and Stock!");

    const obj = {
        name: nameInput,
        price: parseFloat(priceInput),
        stock: parseInt(stockInput),
        category: categoryInput
    };

    const method = id ? 'PUT' : 'POST';
    const url = id ? `${API}/products/${id}` : `${API}/products`;

    try {
        const res = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(obj)
        });
        const data = await res.json();

        if (!res.ok || data.error) alert("❌ Error: " + (data.error || "Unknown"));
        else {
            alert("✅ Product Saved!");
            clearForm();
            loadInventory();
        }
    } catch (e) { alert("❌ Network Error"); }
}

async function deleteProduct(id) {
    if (confirm("Are you sure you want to delete this item?")) {
        await fetch(`${API}/products/${id}`, { method: 'DELETE' });
        loadInventory();
    }
}

// NEW: Edit now accepts Category
function editProduct(id, name, price, stock, category) {
    document.getElementById('edit-id').value = id;
    document.getElementById('prod-name').value = name;
    document.getElementById('prod-price').value = price;
    document.getElementById('prod-stock').value = stock;
    document.getElementById('prod-category').value = (category && category !== 'undefined') ? category : '';
}

function clearForm() {
    document.getElementById('edit-id').value = '';
    document.getElementById('prod-name').value = '';
    document.getElementById('prod-price').value = '';
    document.getElementById('prod-stock').value = '';
    document.getElementById('prod-category').value = '';
}

async function loadSales() {
    try {
        const res = await fetch(`${API}/sales`);
        const data = await res.json();

        document.querySelector('#sales-table tbody').innerHTML = data.map(s => {
            let itemsList = [];
            try { itemsList = JSON.parse(s.items); } catch (e) { }
            const readableItems = itemsList.map(i => `${i.name} (x${i.qty})`).join(', ');
            const totalNum = parseFloat(s.total);

            return `
            <tr>
                <td>${s.date}</td>
                <td>${s.cashier}</td>
                <td style="font-size:0.9em; color:#555;">${readableItems}</td>
                <td style="font-weight:bold;">₱${totalNum.toFixed(2)}</td>
            </tr>
            `;
        }).join('');

        const salesByDate = {};
        data.forEach(s => {
            const dateKey = s.date.split(',')[0].trim();
            const amount = parseFloat(s.total);
            if (salesByDate[dateKey]) salesByDate[dateKey] += amount;
            else salesByDate[dateKey] = amount;
        });

        const chartLabels = Object.keys(salesByDate);
        const chartData = Object.values(salesByDate);

        const ctx = document.getElementById('salesChart').getContext('2d');
        if (myChart) myChart.destroy();

        myChart = new Chart(ctx, {
            type: 'bar',  
            data: {
                labels: chartLabels,
                datasets: [{
                    label: 'Total Sales (₱)',
                    data: chartData,
                    backgroundColor: 'rgba(207, 157, 7, 0.6)',
                    borderColor: 'rgba(41, 128, 185, 1)',
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { beginAtZero: true } }
            }
        });

    } catch (e) { console.error("Error loading sales:", e); }
}

async function loadUsers() {
    const res = await fetch(`${API}/users`);
    const data = await res.json();
    document.querySelector('#users-table tbody').innerHTML = data.map(u => `
        <tr><td>${u.username}</td><td><span style="background:#eee; padding:2px 6px; border-radius:4px;">${u.role}</span></td></tr>
    `).join('');
}

async function addUser() {
    const u = document.getElementById('new-user').value;
    const p = document.getElementById('new-pass').value;
    const r = document.getElementById('new-role').value;
    if (!u || !p) return alert("Fill credentials");

    await fetch(`${API}/users`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p, role: r }) });
    document.getElementById('new-user').value = '';
    document.getElementById('new-pass').value = '';
    loadUsers();
}

window.onload = function () {
    const savedUser = localStorage.getItem('pos_user');
    if (savedUser) {
        currentUser = JSON.parse(savedUser);
        document.getElementById('login-screen').style.display = 'none';
        if (currentUser.role === 'admin') loadAdminDashboard();
        else loadSellerDashboard();
    }
};