let cart = [];
let allMenuItems = [];
let currentCategory = 'All';
let orderDetails;
const detailsForm = document.getElementById('order-details');
const fulfillmentSelect = document.getElementById('fulfillment');
const initialMode = new URLSearchParams(location.search).get('mode');
if (['dine-in', 'takeaway', 'delivery'].includes(initialMode)) fulfillmentSelect.value = initialMode;

function updateOrderFields() {
    const dineIn = fulfillmentSelect.value === 'dine-in';
    const delivery = fulfillmentSelect.value === 'delivery';
    document.getElementById('table-fields').hidden = !dineIn;
    document.getElementById('phone-fields').hidden = dineIn;
    document.getElementById('delivery-fields').hidden = !delivery;
    document.getElementById('guest-table-num').required = dineIn;
    document.getElementById('guest-phone').required = !dineIn;
    document.getElementById('guest-name').required = !dineIn;
    document.getElementById('guest-address').required = delivery;
}

fulfillmentSelect.addEventListener('change', updateOrderFields);
updateOrderFields();
detailsForm.addEventListener('submit', async event => {
    event.preventDefault();
    const fulfillment = fulfillmentSelect.value;
    orderDetails = {
        fulfillment,
        table_number: fulfillment === 'dine-in' ? Number(document.getElementById('guest-table-num').value) : null,
        customer_name: document.getElementById('guest-name').value.trim(),
        contact_phone: document.getElementById('guest-phone').value.trim(),
        delivery_address: document.getElementById('guest-address').value.trim()
    };
    document.getElementById('table-entry-overlay').style.display = 'none';
    document.getElementById('main-interface').style.display = 'block';
    document.getElementById('order-context').textContent = orderLabel(orderDetails);
    await loadCategories();
    await loadMenu();
});

async function loadCategories() {
    try {
        const categories = await api.getCategories();
        const container = document.getElementById('category-scroll');
        container.innerHTML = `<button class="category-pill active" onclick="filterMenu('All', this)">All</button>`;
        categories.forEach(cat => {
            container.innerHTML += `<button class="category-pill" onclick="filterMenu(${cat.id}, this)">${cat.name}</button>`;
        });
    } catch (e) { console.error(e); }
}

async function loadMenu() {
    try {
        allMenuItems = await api.getMenu();
        renderMenu(allMenuItems);
    } catch (e) { console.error(e); }
}

function filterMenu(categoryId, btnElement) {
    document.querySelectorAll('.category-pill').forEach(b => b.classList.remove('active'));
    if (btnElement) btnElement.classList.add('active');

    currentCategory = categoryId;
    const items = categoryId === 'All' ? allMenuItems : allMenuItems.filter(i => i.category_id === categoryId);
    renderMenu(items);
}

function renderMenu(items) {
    const grid = document.getElementById('menu-grid');
    grid.innerHTML = items.map(item => `
        <div class="menu-card fade-in" onclick="addToCart(${item.id})">
            <div class="card-img">
                <img src="${item.image_url || getFoodImage(item.name)}" alt="${item.name}" loading="lazy" onerror="this.src='https://placehold.co/300x200?text=${item.name.substr(0, 4)}'">
            </div>
            <div class="card-body">
                <div style="display: flex; justify-content: space-between; align-items: start;">
                    <h4 class="card-title" style="font-size: 0.95rem; margin-bottom: 0;">${item.name}</h4>
                    <div class="card-price" style="font-size: 0.9rem;">₹${item.price}</div>
                </div>
                <p class="card-desc" style="font-size: 0.75rem; margin-top: 0.25rem;">${item.description}</p>
                <button class="btn btn-primary" style="margin-top: 0.5rem; padding: 0.4rem; font-size: 0.8rem;">Add</button>
            </div>
        </div>
    `).join('');
}

function addToCart(itemId) {
    const item = allMenuItems.find(i => i.id === itemId);
    const existing = cart.find(i => i.id === itemId);

    if (existing) {
        existing.qty++;
    } else {
        cart.push({ ...item, qty: 1 });
    }
    updateCartUI();
    // Vibrate on mobile for feedback
    if (navigator.vibrate) navigator.vibrate(50);
}

function updateCartUI() {
    const floatBtn = document.getElementById('sticky-cart');

    if (cart.length > 0) {
        floatBtn.style.display = 'flex';
        const count = cart.reduce((sum, i) => sum + i.qty, 0);
        const total = cart.reduce((sum, i) => sum + (i.qty * i.price), 0);

        document.getElementById('cart-count').innerText = count;
        document.getElementById('cart-float-total').innerText = '₹' + total.toFixed(2);
        document.getElementById('cart-modal-total').innerText = '₹' + total.toFixed(2);
    } else {
        floatBtn.style.display = 'none';
    }
    renderCartList();
}

function renderCartList() {
    const list = document.getElementById('cart-items-list');
    if (cart.length === 0) list.innerHTML = '<p style="text-align: center; color: var(--text-muted);">Your cart is empty</p>';
    else {
        list.innerHTML = cart.map(item => `
            <div class="cart-item">
                <div style="flex:1">
                    <div style="font-weight:600">${item.name}</div>
                    <div style="font-size:0.8rem; color: var(--text-muted)">₹${item.price}</div>
                </div>
                <div style="display:flex; align-items:center; gap: 0.8rem;">
                    <button class="qty-btn" onclick="updateQty(${item.id}, -1)">-</button>
                    <span style="font-weight: 600;">${item.qty}</span>
                    <button class="qty-btn" onclick="updateQty(${item.id}, 1)">+</button>
                </div>
            </div>
        `).join('');
    }
}

function updateQty(itemId, change) {
    const item = cart.find(i => i.id === itemId);
    if (item) {
        item.qty += change;
        if (item.qty <= 0) cart = cart.filter(i => i.id !== itemId);
        updateCartUI();
    }
}

// Modals
function openCartModal() {
    document.getElementById('cart-modal').classList.add('active');
}
function closeCartModal() {
    document.getElementById('cart-modal').classList.remove('active');
}

async function placeCustomerOrder(button) {
    if (!cart.length || button.disabled) return;
    button.disabled = true;
    try {
        const result = await api.createOrder({
            ...orderDetails,
            status: 'Pending',
            items: cart.map(item => ({ menu_item_id: item.id, quantity: item.qty }))
        });
        if (!result.success) {
            alert(result.error || 'Could not place your order.');
            return;
        }
        cart = [];
        updateCartUI();
        closeCartModal();
        await viewMyOrders();
    } catch (error) {
        alert('Could not place your order. Please try again.');
    } finally {
        button.disabled = false;
    }
}

async function viewMyOrders() {
    document.getElementById('status-modal').classList.add('active');
    const list = document.getElementById('my-orders-list');
    list.textContent = 'Loading orders…';
    try {
        const response = await fetch('/api/my-orders');
        if (!response.ok) throw new Error('Order lookup failed');
        const orders = await response.json();
        list.innerHTML = orders.length ? orders.map(order => `
            <article style="padding: 1rem; border-bottom: 1px solid #64748b;">
                <strong>#${order.id} · ${orderLabel(order)}</strong>
                <p>${orderStatusLabel(order)}</p>
                <p>${order.items.map(item => `${item.quantity} × ${escapeHtml(item.name)}`).join(', ')}</p>
                <p>₹${(order.total_price * 1.05).toFixed(2)} including GST</p>
            </article>
        `).join('') : '<p>No orders from this browser yet.</p>';
    } catch (error) {
        list.textContent = 'Could not load orders. Please try again.';
    }
}

function closeStatusModal() {
    document.getElementById('status-modal').classList.remove('active');
}
