import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { seedIfEmpty, getProducts as dbGetProducts, createProduct, updateProduct, deleteProduct, replaceAllProducts, createOrder, getOrder, updateOrderStatus, getUserOrders } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(cors({ origin: process.env.ORIGIN || '*' }));

// Настройка multer для загрузки файлов
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, path.join(__dirname, '../uploaded/'))
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9)
    cb(null, uniqueSuffix + path.extname(file.originalname))
  }
})

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: function (req, file, cb) {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true)
    } else {
      cb(new Error('Только изображения разрешены'), false)
    }
  }
})

// Создаем папку для загрузок если её нет
import fs from 'fs';
const uploadDir = path.join(__dirname, '../uploaded/');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Раздача статических файлов из папки uploaded
app.use('/uploaded', express.static(path.join(__dirname, '../uploaded/')));


const defaultProducts = [
  { id: 1, sku: 'SKU-001', title: 'Товар 1', brand: 'Brand', price: 1990, oldPrice: 0, volume: '250 мл', country: 'Италия', badges: ['NEW'], category: 'dav_shampoo', image: '' },
  { id: 2, sku: 'SKU-002', title: 'Товар 2', brand: 'Brand', price: 2990, oldPrice: 3490, volume: '200 мл', country: 'США', badges: ['HIT'], category: 'dav_shampoo', image: '' },
];
await seedIfEmpty(defaultProducts);

const dbMem = { cartByUser: new Map() };

let cdekToken = null;
let cdekTokenExpires = 0;

async function getCdekToken() {
  if (cdekToken && Date.now() < cdekTokenExpires) {
    return cdekToken;
  }

  try {
    const response = await fetch('https://api.cdek.ru/v2/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: process.env.LOGIN_CDEK || 's8Z04qq1D35Ize4EDV3A8CarZhMX6i6f',
        client_secret: process.env.PASS_CDEK || 'B3ecBDBf2FthHRWAiJodIceer0QD04ec',
      }),
    });

    if (!response.ok) {
      throw new Error(`CDEK auth failed: ${response.status}`);
    }

    const data = await response.json();
    cdekToken = data.access_token;
    cdekTokenExpires = Date.now() + (data.expires_in - 60) * 1000;
    
    return cdekToken;
  } catch (error) {
    console.error('CDEK token error:', error);
    throw error;
  }
}

// Новый эндпоинт для получения списка ПВЗ
app.post('/api/shipping/cdek/pvz-list', async (req, res) => {
  try {
    const { city } = req.body;
    
    if (!city) {
      return res.status(400).json({ error: 'Город обязателен для поиска ПВЗ' });
    }

    const token = await getCdekToken();

    // Сначала ищем код города
    const citiesResponse = await fetch(`https://api.cdek.ru/v2/location/cities?city=${encodeURIComponent(city)}`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!citiesResponse.ok) {
      throw new Error('CDEK cities error');
    }

    const citiesData = await citiesResponse.json();
    
    if (!citiesData.length) {
      return res.status(400).json({ error: 'Город не найден в системе CDEK' });
    }

    const cityCode = citiesData[0].code;

    // Получаем список ПВЗ в городе
    const pvzResponse = await fetch(`https://api.cdek.ru/v2/deliverypoints?city_code=${cityCode}`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!pvzResponse.ok) {
      throw new Error('CDEK PVZ list error');
    }

    const pvzData = await pvzResponse.json();

    // Фильтруем и форматируем ПВЗ
    const pvzList = pvzData
      .filter(pvz => pvz.is_handout && pvz.type === 'PVZ') // только пункты выдачи
      .map(pvz => ({
        code: pvz.code,
        name: pvz.name,
        address: pvz.location.address,
        address_full: pvz.location.address_full,
        work_time: pvz.work_time,
        phones: pvz.phones,
        city_code: cityCode, // добавляем код города
        coordinates: pvz.location.longitude && pvz.location.latitude ? {
          longitude: pvz.location.longitude,
          latitude: pvz.location.latitude
        } : null
      }));

    res.json({ 
      pvz_list: pvzList,
      city: citiesData[0].city,
      city_code: cityCode
    });

  } catch (error) {
    console.error('CDEK PVZ list error:', error);
    
    // Fallback данные для демонстрации
    res.json({ 
      pvz_list: [
        {
          code: 'MSK1',
          name: 'ПВЗ на Тверской',
          address: 'ул. Тверская, д. 1',
          address_full: 'г. Москва, ул. Тверская, д. 1',
          work_time: 'пн-пт 10:00-20:00, сб-вс 11:00-18:00',
          phones: [{ number: '+79999999999' }],
          city_code: 44 // код Москвы
        },
        {
          code: 'MSK2',
          name: 'ПВЗ на Арбате',
          address: 'ул. Арбат, д. 25',
          address_full: 'г. Москва, ул. Арбат, д. 25',
          work_time: 'пн-вс 09:00-21:00',
          phones: [{ number: '+79999999998' }],
          city_code: 44 // код Москвы
        }
      ],
      city: req.body.city || 'Москва',
      city_code: 44
    });
  }
});

// Эндпоинт для расчета стоимости до конкретного ПВЗ
app.post('/api/shipping/cdek/calculate-to-pvz', async (req, res) => {
  try {
    const { pvzCode, cityCode, products } = req.body; // Добавляем cityCode
    
    if (!pvzCode || !cityCode) {
      return res.status(400).json({ error: 'Код ПВЗ и код города обязательны' });
    }

    const token = await getCdekToken();
    const totalWeight = products.reduce((sum, item) => sum + (item.weight || 500) * item.qty, 1000);

    // Расчет стоимости доставки до города (используем cityCode, а не pvzCode)
    const calculationResponse = await fetch('https://api.cdek.ru/v2/calculator/tarifflist', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        from_location: { code: 44 }, // код города отправителя
        to_location: { code: cityCode }, // код города получателя (используем cityCode)
        packages: [
          {
            weight: totalWeight,
            length: 20,
            width: 20,
            height: 20
          }
        ]
      })
    });

    if (!calculationResponse.ok) {
      throw new Error('CDEK calculation error');
    }

    const calculationData = await calculationResponse.json();

    const deliveryOptions = calculationData.tariff_codes.map(tariff => ({
      tariff_code: tariff.tariff_code,
      tariff_name: tariff.tariff_name,
      delivery_sum: tariff.delivery_sum,
      period_min: tariff.period_min,
      period_max: tariff.period_max,
      pvz_code: pvzCode,
      city_code: cityCode
    }));

    res.json({ 
      delivery_options: deliveryOptions
    });

  } catch (error) {
    console.error('CDEK calculation to PVZ error:', error);
    
    // Fallback данные с реальными ценами (в копейках)
    res.json({ 
      delivery_options: [
        {
          tariff_code: 136,
          tariff_name: 'Посылка склад-склад',
          delivery_sum: 35000, // 350 руб
          period_min: 2,
          period_max: 5,
          pvz_code: req.body.pvzCode,
          city_code: req.body.cityCode
        },
        {
          tariff_code: 138,
          tariff_name: 'Посылка склад-дверь',
          delivery_sum: 45000, // 450 руб
          period_min: 2,
          period_max: 5,
          pvz_code: req.body.pvzCode,
          city_code: req.body.cityCode
        },
        {
          tariff_code: 139,
          tariff_name: 'Экспресс склад-склад',
          delivery_sum: 55000, // 550 руб
          period_min: 1,
          period_max: 2,
          pvz_code: req.body.pvzCode,
          city_code: req.body.cityCode
        }
      ]
    });
  }
});

// Старый эндпоинт для обратной совместимости
app.post('/api/shipping/cdek/calculate', async (req, res) => {
  try {
    const { city, products } = req.body;
    
    if (!city) {
      return res.status(400).json({ error: 'Город обязателен для расчета доставки' });
    }

    const token = await getCdekToken();
    const totalWeight = products.reduce((sum, item) => sum + (item.weight || 500) * item.qty, 1000);

    const citiesResponse = await fetch(`https://api.cdek.ru/v2/location/cities?city=${encodeURIComponent(city)}`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!citiesResponse.ok) {
      throw new Error('CDEK cities error');
    }

    const citiesData = await citiesResponse.json();
    
    if (!citiesData.length) {
      return res.status(400).json({ error: 'Город не найден в системе CDEK' });
    }

    const cityCode = citiesData[0].code;

    const calculationResponse = await fetch('https://api.cdek.ru/v2/calculator/tarifflist', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        from_location: { code: 44 },
        to_location: { code: cityCode },
        packages: [
          {
            weight: totalWeight,
            length: 20,
            width: 20,
            height: 20
          }
        ]
      })
    });

    if (!calculationResponse.ok) {
      throw new Error('CDEK calculation error');
    }

    const calculationData = await calculationResponse.json();

    const deliveryOptions = calculationData.tariff_codes.map(tariff => ({
      tariff_code: tariff.tariff_code,
      tariff_name: tariff.tariff_name,
      delivery_sum: tariff.delivery_sum,
      period_min: tariff.period_min,
      period_max: tariff.period_max
    }));

    res.json({ 
      delivery_options: deliveryOptions,
      city: citiesData[0].city
    });

  } catch (error) {
    console.error('CDEK calculation error:', error);
    res.json({ 
      delivery_options: [
        {
          tariff_code: 136,
          tariff_name: 'Посылка склад-склад',
          delivery_sum: 30000,
          period_min: 2,
          period_max: 5
        },
        {
          tariff_code: 138,
          tariff_name: 'Посылка склад-дверь',
          delivery_sum: 40000,
          period_min: 2,
          period_max: 5
        }
      ],
      city: req.body.city
    });
  }
});

app.post('/api/shipping/cdek/create-order', async (req, res) => {
  try {
    const { orderId, tariff_code, address, pvzCode } = req.body;
    
    const order = await getOrder(orderId);
    if (!order) {
      return res.status(404).json({ error: 'Заказ не найден' });
    }

    const token = await getCdekToken();

    const cdekOrderData = {
      type: 1,
      number: `ORDER-${orderId}`,
      tariff_code,
      sender: {
        company: 'Ваш магазин',
        name: 'Менеджер',
        phones: [{ number: '+79999999999' }]
      },
      recipient: {
        name: order.customer_name,
        phones: [{ number: order.customer_phone }]
      },
      to_location: {
        address: address || order.delivery_address,
        code: pvzCode // добавляем код ПВЗ
      },
      packages: [
        {
          number: `PACKAGE-${orderId}`,
          weight: 1000,
          length: 20,
          width: 20,
          height: 20,
          items: order.items.map(item => ({
            name: item.title,
            ware_key: item.sku,
            payment: {
              value: 0
            },
            cost: item.price / 100,
            weight: 500,
            amount: item.qty
          }))
        }
      ]
    };

    const response = await fetch('https://api.cdek.ru/v2/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(cdekOrderData)
    });

    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.message || 'CDEK order creation failed');
    }

    await updateOrderStatus(orderId, 'CDEK_CREATED', {
      cdekOrderId: data.entity.uuid,
      cdekOrderNumber: data.entity.cdek_number,
      deliveryCost: data.delivery_sum,
      tariffCode: tariff_code,
      pvzCode: pvzCode
    });

    res.json({ 
      success: true,
      cdek_order: data.entity,
      tracking_number: data.entity.cdek_number,
      tracking_url: `https://www.cdek.ru/ru/tracking?order_id=${data.entity.cdek_number}`
    });

  } catch (error) {
    console.error('CDEK order creation error:', error);
    res.status(500).json({ 
      error: 'Ошибка создания заказа в CDEK', 
      message: error.message 
    });
  }
});

// Эндпоинт для загрузки изображений
app.post('/api/upload-image', upload.single('image'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ 
        success: false, 
        error: 'Файл не был загружен' 
      });
    }

    const imagePath = `/uploaded/${req.file.filename}`;
    res.json({ 
      success: true, 
      imagePath: imagePath,
      filename: req.file.filename,
      originalName: req.file.originalname,
      message: 'Изображение успешно загружено' 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: 'Ошибка загрузки изображения',
      message: error.message 
    });
  }
});

app.get('/api/products', async (req, res) => {
  const items = await dbGetProducts();
  res.json({ items });
});

app.get('/api/products/:id', async (req, res) => {
  const items = await dbGetProducts();
  const product = items.find((p) => String(p.id) === req.params.id);
  if (!product) return res.status(404).json({ error: 'Not found' });
  res.json(product);
});

const ADMIN_KEY = process.env.ADMIN_KEY || 'dev123';
app.use('/api/admin', (req, res, next) => {
  const key = req.header('x-admin-key');
  if (key !== ADMIN_KEY) return res.status(401).json({ error: 'Unauthorized' });
  next();
});

app.put('/api/admin/products', async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  await replaceAllProducts(items);
  res.json({ ok: true });
});

app.post('/api/admin/products', async (req, res) => {
  const item = await createProduct(req.body || {});
  res.json(item);
});

app.put('/api/admin/products/:id', async (req, res) => {
  const id = Number(req.params.id);
  const item = await updateProduct(id, req.body || {});
  res.json(item);
});

app.delete('/api/admin/products/:id', async (req, res) => {
  const id = Number(req.params.id);
  await deleteProduct(id);
  res.json({ ok: true });
});

function getUserId(req) {
  return req.header('x-user-id') || 'guest';
}

app.get('/api/cart', (req, res) => {
  const uid = getUserId(req);
  const cart = dbMem.cartByUser.get(uid) || [];
  res.json({ items: cart });
});

app.post('/api/cart', async (req, res) => {
  const uid = getUserId(req);
  const { productId, qty } = req.body || {};
  const products = await dbGetProducts();
  const product = products.find((p) => p.id === productId);
  if (!product) return res.status(400).json({ error: 'Invalid productId' });
  const cart = dbMem.cartByUser.get(uid) || [];
  const existing = cart.find((i) => i.productId === productId);
  if (existing) existing.qty += qty || 1;
  else cart.push({ productId, qty: qty || 1, price: product.price });
  dbMem.cartByUser.set(uid, cart);
  res.json({ items: cart });
});

app.delete('/api/cart/:productId', (req, res) => {
  const uid = getUserId(req);
  const pid = Number(req.params.productId);
  const cart = (dbMem.cartByUser.get(uid) || []).filter((i) => i.productId !== pid);
  dbMem.cartByUser.set(uid, cart);
  res.json({ items: cart });
});

app.post('/api/payments/yookassa', async (req, res) => {
  try {
    const uid = getUserId(req);
    const cart = dbMem.cartByUser.get(uid) || [];
    if (!cart.length) return res.status(400).json({ error: 'Cart is empty' });

    const total = cart.reduce((s, i) => s + i.price * i.qty, 0);
    const value = Math.max(total, 0).toFixed(2);

    let shopId = process.env.YK_SHOP_ID || '';
    let secretKey = process.env.YK_SECRET_KEY || '';

    if (!shopId || !secretKey) {
      return res.status(500).json({ error: 'config_error', message: 'YK_SHOP_ID/YK_SECRET_KEY не заданы' });
    }

    const auth = Buffer.from(`${shopId}:${secretKey}`).toString('base64');
    const idempotenceKey = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const returnUrl = (req.body && req.body.returnUrl) || process.env.RETURN_URL || 'https://example.com';

    const itemsSummary = cart
      .map((i) => `${i.productId}x${i.qty}`)
      .slice(0, 20)
      .join(',');
    const payload = {
      amount: { value, currency: 'RUB' },
      capture: true,
      confirmation: { type: 'redirect', return_url: returnUrl },
      description: `Оплата заказа ${uid}`,
      metadata: { uid: String(uid), items: itemsSummary },
    };

    const r = await fetch('https://api.yookassa.ru/v3/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
        'Idempotence-Key': idempotenceKey,
      },
      body: JSON.stringify(payload),
    });
    const data = await r.json();
    if (!r.ok) {
      const message =
        (data &&
          (data.description ||
            data.message ||
            (Array.isArray(data.errors) &&
              data.errors
                .map((e) => e.description || e.code)
                .filter(Boolean)
                .join('; ')))) ||
        'YooKassa error';
      return res.status(r.status).json({ error: 'yookassa_error', message, details: data });
    }

    const confirmationUrl = data?.confirmation?.confirmation_url || null;
    res.json({ id: data.id, status: data.status, confirmation_url: confirmationUrl });
  } catch (e) {
    res.status(500).json({ error: 'server_error', message: e?.message || String(e) });
  }
});

app.post('/api/orders/create', async (req, res) => {
  try {
    const uid = getUserId(req)
    const cart = dbMem.cartByUser.get(uid) || []
    
    if (!cart.length) {
      return res.status(400).json({ error: 'Корзина пуста' })
    }

    const {
      customerName,
      customerPhone,
      deliveryAddress,
      promoCode,
      deliveryOption,
      deliveryCost = 0,
      pvzCode,
      pvzName
    } = req.body

    if (!customerName || !customerPhone || !deliveryAddress) {
      return res.status(400).json({ error: 'Заполните все обязательные поля' })
    }

    const cartAmount = cart.reduce((sum, item) => sum + item.price * item.qty, 0)
    const discountPercent = promoCode === 'SKIDKA' ? 10 : 0
    const discountAmount = Math.round(cartAmount * discountPercent / 100)
    const deliveryAmount = parseInt(deliveryCost) || 0
    const finalAmount = Math.max(cartAmount - discountAmount + deliveryAmount, 0)

    const products = await dbGetProducts()

    const order = await createOrder({
      userId: uid,
      cartAmount: cartAmount,
      discountAmount: discountAmount,
      deliveryAmount: deliveryAmount,
      finalAmount: finalAmount,
      items: cart.map(item => {
        const product = products.find(p => p.id === item.productId)
        return {
          productId: item.productId,
          qty: item.qty,
          price: item.price,
          title: product?.title || `Товар ${item.productId}`,
          sku: product?.sku || `SKU-${item.productId}`
        }
      }),
      deliveryAddress,
      customerName,
      customerPhone,
      promoCode,
      deliveryOption: {
        ...deliveryOption,
        pvzCode,
        pvzName
      }
    })

    dbMem.cartByUser.set(uid, [])

    res.json({ 
      order: {
        id: order.id,
        status: order.status,
        cartAmount: order.cart_amount,
        discountAmount: order.discount_amount,
        deliveryAmount: order.delivery_amount,
        finalAmount: order.final_amount
      }
    })
  } catch (error) {  
    console.error('Ошибка создания заказа:', error)
    res.status(500).json({ error: 'Ошибка создания заказа', message: error.message })
  }
})

app.post('/api/orders/:orderId/payment', async (req, res) => {
  try {
    const { orderId } = req.params
    const { amount } = req.body
    
    const order = await getOrder(orderId)
    
    if (!order) {
      return res.status(404).json({ error: 'Заказ не найден' })
    }

    const paymentAmount = amount ? (amount / 100) : order.final_amount
    
    const value = paymentAmount.toFixed(2)
    
    let shopId = process.env.YK_SHOP_ID || ''
    let secretKey = process.env.YK_SECRET_KEY || ''

    if (!shopId || !secretKey) {
      return res.status(500).json({ error: 'config_error', message: 'YK_SHOP_ID/YK_SHOP_ID не заданы' })
    }

    const auth = Buffer.from(`${shopId}:${secretKey}`).toString('base64')
    const idempotenceKey = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const returnUrl = req.body.returnUrl || process.env.RETURN_URL || 'https://example.com'

    const payload = {
      amount: { value, currency: 'RUB' },
      capture: true,
      confirmation: { type: 'redirect', return_url: returnUrl },
      description: `Оплата заказа №${orderId}`,
      metadata: { 
        orderId: String(orderId),
        userId: order.user_id,
        orderNumber: `ORDER-${orderId}`
      },
    }

    const response = await fetch('https://api.yookassa.ru/v3/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
        'Idempotence-Key': idempotenceKey,
      },
      body: JSON.stringify(payload),
    })
    
    const data = await response.json()
    
    if (!response.ok) {
      const message = data?.description || data?.message || 'YooKassa error'
      return res.status(response.status).json({ error: 'yookassa_error', message, details: data })
    }

    await updateOrderStatus(orderId, 'PAYMENT_PENDING', {
      yookassaPaymentId: data.id
    })

    const confirmationUrl = data?.confirmation?.confirmation_url || null
    res.json({ 
      id: data.id, 
      status: data.status, 
      confirmation_url: confirmationUrl,
      orderId: orderId
    })
  } catch (error) {
    console.error('Ошибка создания платежа:', error)
    res.status(500).json({ error: 'server_error', message: error?.message || String(error) })
  }
})

app.post('/api/payments/webhook', async (req, res) => {
  try {
    const { event, object } = req.body
    
    if (event === 'payment.succeeded') {
      const orderId = object.metadata?.orderId
      if (orderId) {
        await updateOrderStatus(orderId, 'PAID')
      }
    }
    
    res.json({ received: true })
  } catch (error) {
    console.error('Ошибка webhook:', error)
    res.status(500).json({ error: 'webhook_error' })
  }
})

app.get('/api/orders', async (req, res) => {
  try {
    const uid = getUserId(req)
    const orders = await getUserOrders(uid)
    res.json({ orders })
  } catch (error) {
    console.error('Ошибка получения заказов:', error)
    res.status(500).json({ error: 'Ошибка получения заказов', message: error.message })
  }
})

app.get('/api/orders/:orderId', async (req, res) => {
  try {
    const { orderId } = req.params
    const order = await getOrder(orderId)
    
    if (!order) {
      return res.status(404).json({ error: 'Заказ не найден' })
    }
    
    const uid = getUserId(req)
    if (order.user_id !== uid) {
      return res.status(403).json({ error: 'Доступ запрещен' })
    }

    res.json({ order })
  } catch (error) {
    console.error('Ошибка получения заказа:', error)
    res.status(500).json({ error: 'Ошибка получения заказа', message: error.message })
  }
})

app.post('/api/orders', (req, res) => {
  res.status(410).json({ 
    error: 'deprecated', 
    message: 'Используйте /api/orders/create',
    redirect: '/api/orders/create'
  })
})

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => console.log(`API listening on http://localhost:${PORT}`));