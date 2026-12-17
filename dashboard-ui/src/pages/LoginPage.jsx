import React, { useState } from 'react'
import { RadarLogo } from '../components/ui'

// ─── Login Page ───────────────────────────────────────────────────────────────
export default function LoginPage({ onLogin }) {
  const [key, setKey] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(() => {
    const saved = localStorage.getItem('authError')
    if (saved) localStorage.removeItem('authError')
    if (saved === 'discord_denied') return 'انلغى تسجيل الدخول أو انرفضت الصلاحيات من Discord.'
    return saved ? `صار خلل بتسجيل الدخول: ${saved}` : ''
  })

  const handleKeyLogin = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await fetch('/api/auth/bot-owner/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
      }).then(r => r.json())

      if (data?.success) {
        onLogin(data.token, data.role || 'bot_owner')
      } else {
        setError(data?.error || 'مفتاح خاطئ')
      }
    } catch {
      setError('ما گدرت أتصل بالسيرفر.')
    } finally {
      setLoading(false)
    }
  }

  const handleDiscordLogin = () => {
    window.location.href = '/auth/discord'
  }

  return (
    <div className="login-page">
      <div className="login-shell">
        <section className="login-story" aria-label="نبذة عن لوحة الإدارة">
          <div className="login-story-brand">
            <div className="login-logo"><RadarLogo /></div>
            <div>
              <span className="login-brand-kicker">RADAR · CONTROL</span>
              <strong>منصة إدارة المجتمع</strong>
            </div>
          </div>
          <div className="login-story-copy">
            <span className="login-overline">YOUR SERVER, IN FOCUS</span>
            <h1>كل أدوات مجتمعك،<br /><span>بمكان واحد.</span></h1>
            <p>إدارة واضحة وسريعة للبوت والسيرفرات، بتجربة مصممة حتى تخليك توصل للي تحتاجه بدون تعقيد.</p>
          </div>
          <div className="login-feature-list">
            <div><span>01</span><strong>تحكم مرتب</strong><small>إعدادات البوت والسيرفر بواجهة واحدة</small></div>
            <div><span>02</span><strong>متابعة مباشرة</strong><small>مؤشرات الحالة والتحديثات بوضوح</small></div>
            <div><span>03</span><strong>صلاحيات أوضح</strong><small>كل حساب يشوف مساحة إدارته</small></div>
          </div>
          <div className="login-story-foot"><span className="status-dot online" /> مساحة الإدارة الخاصة بيك</div>
        </section>

        <section className="login-box">
          <div className="login-form-heading">
            <span className="login-overline">WELCOME BACK</span>
            <h2 className="login-title">تسجيل الدخول</h2>
            <p className="login-subtitle">اختار طريقة الدخول المناسبة لحسابك.</p>
          </div>

        {error && <div className="error-msg">{error}</div>}

        {/* ─── Bot Owner ─────────────────────────────────── */}
        <div style={{ marginBottom: '8px' }}>
          <label className="form-label">
            👑 مالك البوت — مفتاح الدخول
          </label>
        </div>
        <form onSubmit={handleKeyLogin}>
          <div className="form-group">
            <input
              type="password"
              className="form-input"
              placeholder="اكتب مفتاح لوحة التحكم..."
              value={key}
              onChange={e => setKey(e.target.value)}
              required
            />
            <div className="form-hint">تلكى المفتاح بإعدادات البوت (dashboardKey).</div>
          </div>
          <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%' }} disabled={loading}>
            {loading ? '⏳ دا أتحقق...' : '🔑 دخول كمالك البوت'}
          </button>
        </form>

        {/* ─── Divider ───────────────────────────────────── */}
        <div className="login-divider"><span>أو</span></div>

        {/* ─── Server Owner ──────────────────────────────── */}
        <div style={{ marginBottom: '12px' }}>
          <label className="form-label">
            🔑 مالك السيرفر — عبر Discord
          </label>
          <div className="form-hint" style={{ marginBottom: '10px' }}>
            سجّل دخولك بحساب Discord المالك للسيرفر.
          </div>
        </div>
        <button className="discord-btn" onClick={handleDiscordLogin}>
          <svg width="22" height="16" viewBox="0 0 71 55" fill="#fff" xmlns="http://www.w3.org/2000/svg">
            <path d="M60.1045 4.8978C55.5792 2.8214 50.7265 1.2916 45.6527 0.41542C45.5603 0.39851 45.468 0.440769 45.4204 0.525289C44.7963 1.6353 44.105 3.0834 43.6209 4.2216C38.1637 3.4046 32.7345 3.4046 27.3892 4.2216C26.905 3.0581 26.1886 1.6353 25.5617 0.525289C25.5141 0.443589 25.4218 0.40133 25.3294 0.41542C20.2584 1.2888 15.4057 2.8186 10.8776 4.8978C10.8384 4.9147 10.8048 4.9429 10.7825 4.9795C1.57795 18.7309 -0.943561 32.1443 0.293408 45.3914C0.299005 45.4562 0.335386 45.5182 0.385761 45.5576C6.45866 50.0174 12.3413 52.7249 18.1147 54.5195C18.2071 54.5477 18.305 54.5139 18.3638 54.4378C19.7295 52.5728 20.9469 50.6063 21.9907 48.5383C22.0523 48.4172 21.9935 48.2735 21.8676 48.2256C19.9366 47.4931 18.0979 46.6 16.3292 45.5858C16.1893 45.5041 16.1781 45.304 16.3068 45.2082C16.679 44.9293 17.0513 44.6391 17.4067 44.3461C17.471 44.2926 17.5606 44.2813 17.6362 44.3151C29.2558 49.6202 41.8354 49.6202 53.3179 44.3151C53.3935 44.2785 53.4831 44.2898 53.5502 44.3433C53.9057 44.6363 54.2779 44.9293 54.6529 45.2082C54.7816 45.304 54.7732 45.5041 54.6333 45.5858C52.8646 46.6197 51.0259 47.4931 49.0921 48.2228C48.9662 48.2707 48.9102 48.4172 48.9718 48.5383C50.038 50.6034 51.2554 52.5699 52.5959 54.435C52.6519 54.5139 52.7526 54.5477 52.845 54.5195C58.6464 52.7249 64.529 50.0174 70.6019 45.5576C70.6551 45.5182 70.6887 45.459 70.6943 45.3942C72.1747 30.0791 68.2147 16.7757 60.1968 4.9823C60.1772 4.9429 60.1437 4.9147 60.1045 4.8978Z"/>
          </svg>
          تسجيل الدخول بـ Discord
        </button>

        <div style={{ marginTop: '20px', padding: '14px', background: 'rgba(88,101,242,0.08)', borderRadius: '10px', border: '1px solid var(--border)' }}>
          <div style={{ fontSize: '12px', color: 'var(--muted)', lineHeight: '1.7' }}>
            <div>👑 <strong style={{ color: 'var(--gold)' }}>مالك البوت:</strong> يدير إعدادات البوت العامة.</div>
            <div>🔑 <strong style={{ color: 'var(--cyan)' }}>مالك السيرفر:</strong> يدير إعدادات سيرفره بس.</div>
          </div>
        </div>
        </section>
      </div>
    </div>
  )
}
