'use strict';
const $ = id => document.getElementById(id);
const modes = ['dine-in','takeaway','delivery'];
let mode = new URLSearchParams(location.search).get('mode');
if (!modes.includes(mode)) mode = 'dine-in';
let cart = new Map();
let allMenuItems = [];
let categories = [];
let currentCategory = 'All';
let posting = false;
const money = amount => '₹' + Number(amount).toFixed(2);
const subtotal = () => [...cart.values()].reduce((sum,row) => sum + Math.round(row.price * 100) * row.qty,0) / 100;
function el(tag, css, content) {
    const node=document.createElement(tag);
    if(css) node.className=css;
    if(content!==undefined) node.textContent=String(content);
    return node;
}
function btn(css, text, fn, label) {
    const node=el('button',css,text); node.type='button';
    if(label) node.setAttribute('aria-label',label);
    node.addEventListener('click',fn); return node;
}
function setMode(value) {
    if(!modes.includes(value))return;
    mode=value; $('fulfillment').value=mode;
    document.querySelectorAll('[data-mode]').forEach(node=>node.setAttribute('aria-pressed',String(node.dataset.mode===mode)));
    const dine=mode==='dine-in', delivery=mode==='delivery';
    $('table-fields').hidden=!dine; $('phone-fields').hidden=dine; $('delivery-fields').hidden=!delivery;
    $('guest-table-num').required=dine; $('guest-phone').required=!dine;
    $('guest-name').required=!dine; $('guest-address').required=delivery;
    $('name-hint').hidden=!dine;
}
document.querySelectorAll('[data-mode]').forEach(node=>node.addEventListener('click',()=>setMode(node.dataset.mode)));
$('fulfillment').addEventListener('change',()=>setMode($('fulfillment').value)); setMode(mode);

function imagePath(item) {
    const fallback=foodImages[item.name];
    const candidate=item.image_url||fallback;
    if(!candidate)return null;
    try { const url=new URL(candidate,location.href);
        return url.origin===location.origin && ['/img/','/media/'].some(p=>url.pathname.startsWith(p)) ? url.href : null;
    } catch {return null;}
}
function renderCategories() {
    const wrap=$('category-scroll'); wrap.replaceChildren();
    const entries=[{id:'All',name:'All'},...categories];
    for(const cat of entries) {
        const b=btn('category-pill',cat.name,()=>{
            currentCategory=String(cat.id); renderCategories(); renderMenu();
        });
        b.setAttribute('aria-pressed',String(currentCategory===String(cat.id))); wrap.append(b);
    }
}
function renderMenu() {
    const q=$('menu-search').value.trim().toLowerCase();
    const items=allMenuItems.filter(item=>(currentCategory==='All'||String(item.category_id)===currentCategory)&&
        (!q||[item.name,item.description,item.category_name].some(x=>String(x||'').toLowerCase().includes(q))));
    $('menu-count').textContent=items.length+' '+(items.length===1?'dish':'dishes');
    const grid=$('menu-grid');grid.replaceChildren();grid.setAttribute('aria-busy','false');
    if(!items.length){grid.append(el('p','menu-empty','No dishes match your search.'));return;}
    for(const item of items) {
        const card=el('article','food-card');
        const path=imagePath(item);
        if(path) {
            const image=el('img');image.src=path;image.alt=item.name;image.loading='lazy';
            image.addEventListener('error',()=>image.replaceWith(el('div','image-unavailable','Image unavailable')),{once:true});card.append(image);
        } else card.append(el('div','image-unavailable','Image unavailable'));
        const body=el('div','food-card-body');body.append(el('span','food-category',item.category_name||'Menu'),el('h3','',item.name));
        if(item.description) body.append(el('p','',item.description));
        const bottom=el('div','food-card-bottom');
        const available=Number(item.available)===1;
        const add=btn('',available?'Add +':'Unavailable',()=>addToCart(item.id),'Add '+item.name);
        add.disabled=!available;
        bottom.append(el('span','food-price',money(item.price)),add);body.append(bottom);card.append(body);grid.append(card);
    }
}
async function loadMenu() {
    const grid=$('menu-grid');grid.setAttribute('aria-busy','true');grid.replaceChildren(el('p','menu-empty','Loading today’s dishes…'));
    try{
        const [items,cats]=await Promise.all([api.getMenu(),api.getCategories()]);
        if(!Array.isArray(items)||!Array.isArray(cats))throw Error('Menu unavailable');
        allMenuItems=items.filter(item=>Number.isSafeInteger(Number(item.id))&&Number(item.id)>0&&typeof item.name==='string'&&Number.isFinite(Number(item.price))&&Number(item.price)>=0).map(item=>({...item,id:Number(item.id),price:Number(item.price)}));
        categories=cats.filter(c=>Number.isSafeInteger(Number(c.id))&&typeof c.name==='string');
        renderCategories();renderMenu();
    } catch{
        grid.setAttribute('aria-busy','false');$('menu-count').textContent='Menu unavailable';
        grid.replaceChildren(el('p','menu-empty','Could not load the menu. Please try again.'),btn('secondary-btn','Retry menu',loadMenu));
    }
}
$('menu-search').addEventListener('input',renderMenu);
function addToCart(id) {
    const item=allMenuItems.find(row=>row.id===id&&Number(row.available)===1);
    if(!item)return;
    const old=cart.get(id);
    if((old?.qty||0)>=100||(!old&&cart.size>=100)){ $('cart-feedback').textContent='Maximum quantity reached.';return; }
    cart.set(id,{...item,qty:(old?.qty||0)+1});
    updateCartUI();$('cart-feedback').textContent=item.name+' added to cart.';
}
function changeQty(id,change) {
    const old=cart.get(id);if(!old)return;
    if(old.qty+change<=0)cart.delete(id);
    else if(old.qty+change<=100)cart.set(id,{...old,qty:old.qty+change});
    updateCartUI();
}
function updateCartUI() {
    const count=[...cart.values()].reduce((sum,row)=>sum+row.qty,0);
    $('header-count').textContent=count;$('cart-count').textContent=count;$('cart-float-total').textContent=money(subtotal());
    $('sticky-cart').hidden=!count;$('cart-modal-total').textContent=money(subtotal());$('details-total').textContent=money(subtotal());
    $('continue-checkout').disabled=!count;$('confirm-order').disabled=!count||posting;
    const list=$('cart-items-list');list.replaceChildren();
    if(!count)list.append(el('p','muted','Your cart is empty. Explore the menu and choose a dish.'));
    for(const row of cart.values()){
        const line=el('div','cart-line'),info=el('div'),qty=el('div','quantity-control');
        info.append(el('strong','',row.name),el('small','',money(row.price)+' each'));
        qty.append(btn('','−',()=>changeQty(row.id,-1),'Remove one '+row.name),el('strong','',row.qty),btn('','+',()=>changeQty(row.id,1),'Add one '+row.name));
        line.append(info,qty);list.append(line);
    }
}
function openDialog(id) { const dialog=$(id);if(!dialog.open)dialog.showModal(); }
function closeDialog(id) {const dialog=$(id);if(dialog.open)dialog.close();}
function openCartModal(){updateCartUI();openDialog('cart-modal');}
$('header-cart').addEventListener('click',openCartModal);$('sticky-cart').addEventListener('click',openCartModal);
document.querySelectorAll('[data-close]').forEach(node=>node.addEventListener('click',()=>{if(!posting)closeDialog(node.dataset.close);}));
$('details-modal').addEventListener('cancel',event=>{if(posting)event.preventDefault();});
$('continue-checkout').addEventListener('click',()=>{
    if(!cart.size)return;
    setMode(mode);$('order-error').hidden=true;updateCartUI();closeDialog('cart-modal');openDialog('details-modal');
});
$('back-to-cart').addEventListener('click',()=>{if(!posting){closeDialog('details-modal');openCartModal();}});
$('order-details').addEventListener('submit',async event=>{
    event.preventDefault();if(posting||!cart.size)return;
    const data={
        fulfillment:mode,
        table_number:mode==='dine-in'?Number($('guest-table-num').value):null,
        customer_name:$('guest-name').value.trim(),
        contact_phone:mode==='dine-in'?'':$('guest-phone').value.trim(),
        delivery_address:mode==='delivery'?$('guest-address').value.trim():'',
        status:'Pending',
        items:[...cart.values()].map(row=>({menu_item_id:row.id,quantity:row.qty}))
    };
    const alert=$('order-error');alert.hidden=true;
    if((mode!=='dine-in'&&!data.customer_name)||(mode==='delivery'&&data.delivery_address.length<10)){
        alert.textContent='Please enter your complete order details.';alert.hidden=false;return;
    }
    posting=true;updateCartUI();$('confirm-order').textContent='Sending…';
    $('back-to-cart').disabled=true;
    try{
        const result=await api.createOrder(data);
        if(!result.success){alert.textContent=result.error||'Could not place your order. Please check and try again.';alert.hidden=false;return;}
        cart.clear();updateCartUI();closeDialog('details-modal');await viewMyOrders();
    }catch{alert.textContent='Could not confirm the response. Check My orders before trying again.';alert.hidden=false;}
    finally{posting=false;updateCartUI();$('confirm-order').textContent='Confirm order';$('back-to-cart').disabled=false;}
});
async function viewMyOrders() {
    openDialog('status-modal');
    const wrap=$('my-orders-list');wrap.textContent='Loading orders…';
    try{
        const res=await fetch('/api/my-orders');if(!res.ok)throw Error('Order lookup failed');
        const orders=await res.json();if(!Array.isArray(orders))throw Error('Invalid response');
        wrap.replaceChildren();
        if(!orders.length){wrap.append(el('p','muted','No orders from this browser yet.'));return;}
        for(const order of orders){const record=el('article','order-record');
            // Status labels can include escaped strings; use plain text here.
            const status=order.status==='Pending'?'Awaiting staff confirmation':order.status==='Served'&&order.fulfillment==='delivery'?'Delivered':order.status==='Served'&&order.fulfillment==='takeaway'?'Picked up':order.status;
            record.append(el('strong','', '#'+order.id+' · '+orderLabel(order)),el('p','',status),
                el('p','',(Array.isArray(order.items)?order.items:[]).map(item=>item.quantity+' × '+item.name).join(', ')),el('p','',money(Number(order.total_price)*1.05)+' including GST'));wrap.append(record);
        }
    }catch{wrap.textContent='Could not load orders. Please try again.';}
}
$('orders-button').addEventListener('click',viewMyOrders);$('refresh-orders').addEventListener('click',viewMyOrders);
updateCartUI();loadMenu();
