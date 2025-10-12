import React, { useEffect, useMemo, useState } from 'react'
import { getProducts, saveProducts, getPromoConfig, savePromoConfig } from '../api.js'

export default function AdminPanel() {
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState([])
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [promoCode, setPromoCode] = useState('')
  const [promoPercent, setPromoPercent] = useState(0)
  const [focusId, setFocusId] = useState(null)
  const [activeTab, setActiveTab] = useState('products')
  const [editingItem, setEditingItem] = useState(null)
  const [showAddModal, setShowAddModal] = useState(false)

  useEffect(() => {
    getProducts().then(r => setItems(r.items || [])).finally(() => setLoading(false))
    const cfg = getPromoConfig()
    setPromoCode(cfg.code || '')
    setPromoPercent(cfg.percent || 0)
  }, [])

  const categories = useMemo(() => Array.from(new Set(items.map(i => i.category))).filter(Boolean), [items])
  const categoryOptions = useMemo(() => (
    [
      { value: 'dav_shampoo', title: 'Шампуни' },
      { value: 'dav_body', title: 'Гели/Body' },
      { value: 'dav_cond', title: 'Кондиционеры' },
      { value: 'dav_mask_treat', title: 'Маски/Уход' },
      { value: 'dav_leave_in', title: 'Несмываемый уход' },
      { value: 'dav_styling', title: 'Стайлинг' },
      { value: 'dav_refil', title: 'Рефил/Скрин' }
    ]
  ), [])

  const view = useMemo(() => {
    let v = items
    if (q) {
      const s = q.toLowerCase()
      v = v.filter(i => i.title.toLowerCase().includes(s) || String(i.id).includes(s) || i.sku.toLowerCase().includes(s))
    }
    if (cat) v = v.filter(i => i.category === cat)
    return v
  }, [items, q, cat])

  const updateField = (id, field, value) => {
    setItems(prev => prev.map(p => p.id === id ? { ...p, [field]: value } : p))
  }

  const handleImageUpload = async (id, file) => {
    if (!file || !file.type.startsWith('image/')) {
      alert('❌ Пожалуйста, выберите изображение')
      return
    }

    // Проверяем размер файла (максимум 5МБ)
    if (file.size > 5 * 1024 * 1024) {
      alert('❌ Размер файла не должен превышать 5МБ')
      return
    }

    // Создаем превью для немедленного отображения
    const reader = new FileReader()
    reader.onload = (e) => {
      updateField(id, '_imagePreview', e.target.result)
    }
    reader.readAsDataURL(file)

    // Загружаем файл на сервер
    try {
      const formData = new FormData()
      formData.append('image', file)

      const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:4000'}/api/upload-image`, {
        method: 'POST',
        body: formData
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      const result = await response.json()

      if (result.success) {
        updateField(id, 'image', result.imagePath)
        console.log('✅ Изображение загружено на сервер:', result.filename)
        alert('✅ Изображение успешно загружено!')
      } else {
        alert('❌ Ошибка загрузки: ' + (result.error || 'Неизвестная ошибка'))
        updateField(id, '_imagePreview', '')
      }
    } catch (error) {
      console.error('Ошибка загрузки:', error)
      alert('❌ Ошибка загрузки файла')
      updateField(id, '_imagePreview', '')
    }
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = (e, id) => {
    e.preventDefault()
    e.stopPropagation()
    
    const files = Array.from(e.dataTransfer.files)
    if (files.length > 0) {
      handleImageUpload(id, files[0])
    }
  }

  const removeItem = (id) => setItems(prev => prev.filter(p => p.id !== id))

  const addItem = () => {
    const maxId = items.reduce((m, i) => Math.max(m, i.id), 0)
    const next = {
      id: maxId + 1,
      sku: `NEW-${(maxId + 1).toString().padStart(4, '0')}`,
      title: 'Новый товар',
      brand: 'Brand',
      price: 1990,
      oldPrice: 0,
      volume: '',
      country: 'Россия',
      badges: [],
      category: 'dav_shampoo',
      image: '',
      description: ''
    }
    setItems(prev => [next, ...prev])
    setShowAddModal(false)
  }

  const persist = async () => {
    setLoading(true)
    try {
      await saveProducts(items)
      await savePromoConfig({ code: promoCode, percent: promoPercent })
      alert('✅ Данные успешно сохранены!')
    } catch (error) {
      alert('❌ Ошибка при сохранении: ' + error.message)
    } finally { 
      setLoading(false) 
    }
  }

  if (loading) return (
    <div className="admin-container">
      <div className="admin-loading">
        <div className="loading-spinner"></div>
        <p>Загрузка панели администратора...</p>
      </div>
    </div>
  )

  return (
    <div className="admin-container">
      {/* Header */}
      <div className="admin-header">
        <div className="admin-header-content">
          <h1 className="admin-title">
            <span className="admin-icon">⚙️</span>
            Панель администратора
          </h1>
          <div className="admin-actions">
            <button className="btn-save" onClick={persist} disabled={loading}>
              {loading ? '💾 Сохранение...' : '💾 Сохранить все'}
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="admin-tabs">
        <button 
          className={`admin-tab ${activeTab === 'products' ? 'active' : ''}`}
          onClick={() => setActiveTab('products')}
        >
          📦 Товары ({items.length})
        </button>
        <button 
          className={`admin-tab ${activeTab === 'promo' ? 'active' : ''}`}
          onClick={() => setActiveTab('promo')}
        >
          🎟️ Промокоды
        </button>
        <button 
          className={`admin-tab ${activeTab === 'preview' ? 'active' : ''}`}
          onClick={() => setActiveTab('preview')}
        >
          👁️ Предпросмотр
        </button>
      </div>

      {/* Content */}
      <div className="admin-content">
        {activeTab === 'products' && (
          <>
            {/* Controls */}
            <div className="admin-controls">
              <div className="controls-left">
                <div className="search-group">
                  <input 
                    className="admin-search" 
                    placeholder="🔍 Поиск по названию, ID или SKU..." 
                    value={q} 
                    onChange={e => setQ(e.target.value)} 
                  />
                </div>
                <select className="admin-select" value={cat} onChange={e => setCat(e.target.value)}>
                  <option value="">Все категории</option>
                  {categoryOptions.map(c => <option key={c.value} value={c.value}>{c.title}</option>)}
                </select>
              </div>
              <button className="btn-add" onClick={() => setShowAddModal(true)}>
                ➕ Добавить товар
              </button>
            </div>

            {/* Products Grid */}
            <div className="admin-products-grid">
              {view.map(p => (
                <div className="admin-product-card" key={p.id} data-product-id={p.id}>
                  <div className="product-card-header">
                    <div className="product-id">ID: {p.id}</div>
                    <button className="btn-delete" onClick={() => removeItem(p.id)}>
                      🗑️
                    </button>
                  </div>
                  
                  <div className="product-form">
                    <div className="form-row">
                      <div className="form-group">
                        <label>SKU</label>
                        <input 
                          value={p.sku} 
                          onChange={e => updateField(p.id, 'sku', e.target.value)}
                          className="form-input"
                        />
                      </div>
                      <div className="form-group">
                        <label>Категория</label>
                        <select 
                          value={p.category || ''} 
                          onChange={e => updateField(p.id, 'category', e.target.value)}
                          className="form-select"
                        >
                          {categoryOptions.map(c => <option key={c.value} value={c.value}>{c.title}</option>)}
                        </select>
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Название товара</label>
                      <input 
                        value={p.title} 
                        onChange={e => updateField(p.id, 'title', e.target.value)}
                        className="form-input"
                        placeholder="Введите название товара"
                      />
                    </div>

                    <div className="form-row">
                      <div className="form-group">
                        <label>Цена (₽)</label>
                        <input 
                          type="number" 
                          value={p.price} 
                          onChange={e => updateField(p.id, 'price', Number(e.target.value) || 0)}
                          className="form-input"
                        />
                      </div>
                      <div className="form-group">
                        <label>Старая цена (₽)</label>
                        <input 
                          type="number" 
                          value={p.oldPrice || 0} 
                          onChange={e => updateField(p.id, 'oldPrice', Number(e.target.value) || 0)}
                          className="form-input"
                        />
                      </div>
                    </div>

                    <div className="form-row">
                      <div className="form-group">
                        <label>Объем</label>
                        <input 
                          value={p.volume || ''} 
                          onChange={e => updateField(p.id, 'volume', e.target.value)}
                          className="form-input"
                          placeholder="например: 250 мл"
                        />
                      </div>
                      <div className="form-group">
                        <label>Страна</label>
                        <input 
                          value={p.country || ''} 
                          onChange={e => updateField(p.id, 'country', e.target.value)}
                          className="form-input"
                          placeholder="например: Италия"
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Бренд</label>
                      <input 
                        value={p.brand || ''} 
                        onChange={e => updateField(p.id, 'brand', e.target.value)}
                        className="form-input"
                        placeholder="например: Davines"
                      />
                    </div>

                    <div className="form-group">
                      <label>Изображение товара</label>
                      <div 
                        className={`image-upload-area ${p._imagePreview || p.image ? 'has-image' : ''}`}
                        onDragOver={handleDragOver}
                        onDrop={(e) => handleDrop(e, p.id)}
                      >
                        {p._imagePreview || p.image ? (
                          <div className="image-upload-preview">
                            <img 
                              src={p._imagePreview || (
                                p.image?.startsWith('/uploaded/') 
                                  ? `${import.meta.env.VITE_API_URL || 'http://localhost:4000'}${p.image}` 
                                  : encodeURI(`${import.meta.env.BASE_URL}${(p.image || '').replace(/^\//, '')}`)
                              )} 
                              alt={p.title}
                              className="preview-image"
                            />
                            <div className="image-upload-overlay">
                              <button 
                                type="button"
                                className="btn-change-image"
                                onClick={() => document.getElementById(`file-input-${p.id}`).click()}
                              >
                                📷 Заменить фото
                              </button>
                              <button 
                                type="button"
                                className="btn-remove-image"
                                onClick={() => {
                                  updateField(p.id, 'image', '')
                                  updateField(p.id, '_imagePreview', '')
                                }}
                              >
                                🗑️ Удалить
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="image-upload-placeholder">
                            <div className="upload-icon">📷</div>
                            <div className="upload-text">
                              <strong>Перетащите изображение сюда</strong>
                              <span>или</span>
                              <button 
                                type="button"
                                className="btn-select-file"
                                onClick={() => document.getElementById(`file-input-${p.id}`).click()}
                              >
                                выберите файл
                              </button>
                            </div>
                            <div className="upload-hint">PNG, JPG, GIF до 5МБ</div>
                          </div>
                        )}
                        <input
                          id={`file-input-${p.id}`}
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            if (e.target.files[0]) {
                              handleImageUpload(p.id, e.target.files[0])
                            }
                          }}
                        />
                      </div>
                      
                      {/* Дополнительное поле для ручного ввода пути */}
                      <div className="manual-path-group">
                        <label>Или введите путь к изображению:</label>
                        <input 
                          value={p.image || ''} 
                          onChange={e => updateField(p.id, 'image', e.target.value)}
                          className="form-input"
                          placeholder="например: dav shampoo/product.jpg"
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Описание</label>
                      <textarea 
                        value={p.description || ''} 
                        onChange={e => updateField(p.id, 'description', e.target.value)}
                        className="form-textarea"
                        placeholder="Описание товара, эффект, аромат..."
                        rows="3"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {view.length === 0 && (
              <div className="admin-empty">
                <div className="empty-icon">📦</div>
                <h3>Товары не найдены</h3>
                <p>Попробуйте изменить критерии поиска или добавьте новый товар</p>
              </div>
            )}
          </>
        )}

        {activeTab === 'promo' && (
          <div className="admin-promo-section">
            <div className="promo-card">
              <h3>🎟️ Настройка промокодов</h3>
              <div className="form-row">
                <div className="form-group">
                  <label>Промокод</label>
                  <input 
                    value={promoCode} 
                    onChange={e => setPromoCode(e.target.value)}
                    className="form-input"
                    placeholder="например: SKIDKA10"
                  />
                </div>
                <div className="form-group">
                  <label>Скидка (%)</label>
                  <input 
                    type="number" 
                    value={promoPercent} 
                    onChange={e => setPromoPercent(Number(e.target.value) || 0)}
                    className="form-input"
                    min="0"
                    max="100"
                  />
                </div>
              </div>
              <div className="promo-preview">
                <strong>Текущий промокод:</strong> {promoCode || 'не установлен'} 
                {promoPercent > 0 && <span className="discount-badge">-{promoPercent}%</span>}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'preview' && (
          <div className="admin-preview-section">
            <h3>👁️ Предпросмотр каталога</h3>
            <div className="preview-grid">
              {items.map(p => {
                const img = p.image ? (
                  p.image.startsWith('/uploaded/') 
                    ? `${import.meta.env.VITE_API_URL || 'http://localhost:4000'}${p.image}` 
                    : encodeURI(`${import.meta.env.BASE_URL}${p.image.replace(/^\//, '')}`)
                ) : ''
                return (
                  <div key={`preview-${p.id}`} className="preview-card">
                    <div className="preview-media">
                      {img ? (
                        <img className="preview-img" src={img} alt={p.title} />
                      ) : (
                        <div className="preview-placeholder">4:5</div>
                      )}
                      {!!(p.badges && p.badges.length) && <span className="preview-badge">{p.badges[0]}</span>}
                    </div>
                    <div className="preview-info">
                      <div className="preview-title" title={p.title}>{p.title}</div>
                      <div className="preview-meta">{[p.brand, p.volume].filter(Boolean).join(' · ')}</div>
                      <div className="preview-price-row">
                        <div className="preview-price">{p.price} ₽</div>
                        {p.oldPrice > 0 && <div className="preview-old-price">{p.oldPrice} ₽</div>}
                      </div>
                    </div>
                    <button
                      className="preview-edit-btn"
                      title="Редактировать"
                      onClick={() => {
                        setActiveTab('products')
                        setFocusId(p.id)
                        setTimeout(() => {
                          const element = document.querySelector(`[data-product-id="${p.id}"]`)
                          element?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        }, 100)
                      }}
                    >
                      ✏️
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Add Modal */}
      {showAddModal && (
        <div className="modal-overlay" onClick={() => setShowAddModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>➕ Добавить новый товар</h3>
              <button className="modal-close" onClick={() => setShowAddModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              <p>Новый товар будет добавлен с базовыми настройками. Вы сможете отредактировать его после добавления.</p>
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setShowAddModal(false)}>
                Отмена
              </button>
              <button className="btn-primary" onClick={addItem}>
                Добавить товар
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}


