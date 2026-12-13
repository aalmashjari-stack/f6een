import { useEffect, useState } from 'react'
import { loadAdminNews, saveNews, listCategoryRows } from '../../lib/admin'
import { uploadArt } from '../../lib/uploads'
import { NewCategoryNews, type News as NewsRow } from '../../components/NewCategoryNews'
import { useLoad } from '../shared'

/**
 * لسان «الإعلان» — نافذة «فئة جديدة» التي تظهر فوق الإعداد عند فتح التطبيق
 * (طلب علي ١٣ ديسمبر ٢٠٢٦). كانت في الحزمة فتنتظر تحديث المتجرين؛ الآن
 * صفٌّ في القاعدة (`news`) يُقرأ عند كلّ فتح.
 *
 * **تبديل الفئة يعيد إظهارها للجميع** (مفتاحٌ جديد)؛ وتصحيح الرابط أو الشعار
 * لا يعيدها لمن أغلقها. وهي للمدير العامّ: تظهر لكلّ لاعب.
 */
export function News() {
  const { data, err, reload } = useLoad(loadAdminNews)
  const { data: cats } = useLoad(async () => {
    const { CATEGORIES } = await import('../../game/bank')
    const rows = await listCategoryRows()
    return [...new Set([...CATEGORIES, ...rows.map((r) => r.name)])]
  })

  const [active, setActive] = useState(true)
  const [category, setCategory] = useState('')
  const [art, setArt] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [logo, setLogo] = useState<string | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (!data) return
    setActive(data.active)
    setCategory(data.category)
    setArt(data.art_url)
    setName(data.sponsor_name ?? '')
    setLogo(data.sponsor_logo)
    setUrl(data.sponsor_url ?? '')
  }, [data])

  const changesCategory = !!data && category.trim() !== data.category

  async function upload(file: File | undefined, set: (u: string) => void) {
    if (!file) return
    setMsg(null)
    setBusy(true)
    try {
      set(await uploadArt(file, 'categories'))
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر رفع الصورة' })
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    setBusy(true)
    setMsg(null)
    try {
      await saveNews({ active, category: category.trim(), art, name, logo, url })
      setMsg({
        ok: true,
        text: !active
          ? 'حُفظ — النافذة موقوفة'
          : changesCategory
            ? 'حُفظ — تظهر لكلّ لاعب في فتحه القادم'
            : 'حُفظ — تظهر لمن لم يغلقها بعد',
      })
      reload()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر الحفظ' })
    } finally {
      setBusy(false)
    }
  }

  if (err) return <p className="a-err">{err}</p>

  /* المعاينة بصورة الفئة حين لا صورة خاصّة — كما تراها الشاشة. */
  const shown: NewsRow = {
    key: 'preview',
    active: true,
    category: category.trim() || '—',
    art: art ?? (data && category.trim() === data.category ? data.art : null),
    sponsor_name: name.trim() || null,
    sponsor_logo: logo,
    sponsor_url: url.trim() || null,
  }

  return (
    <>
      <p className="a-note">
        النافذة تظهر فوق صفحة الإعداد مرّةً واحدة في كلّ جهاز — في الموقع والتطبيقين، بلا تحديث. تبديل الفئة
        يعيد إظهارها للجميع.
      </p>

      <form
        className="a-form"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="a-field">
          <label htmlFor="n-cat">الفئة</label>
          <input
            id="n-cat"
            className="a-in"
            list="n-cats"
            value={category}
            maxLength={60}
            onChange={(e) => setCategory(e.target.value)}
          />
          <datalist id="n-cats">
            {(cats ?? []).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        <div className="a-field">
          <label htmlFor="n-art">الصورة {art ? '' : '(صورة الفئة)'}</label>
          <input
            id="n-art"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void upload(e.target.files?.[0], setArt)}
          />
          {art && (
            <button type="button" className="a-btn" onClick={() => setArt(null)}>
              صورة الفئة بدلها
            </button>
          )}
        </div>

        <div className="a-field">
          <label htmlFor="n-name">اسم الراعي</label>
          <input
            id="n-name"
            className="a-in"
            dir="ltr"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="a-field">
          <label htmlFor="n-logo">شعار الراعي</label>
          <input
            id="n-logo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void upload(e.target.files?.[0], setLogo)}
          />
          {logo && (
            <button type="button" className="a-btn" onClick={() => setLogo(null)}>
              بلا شعار
            </button>
          )}
        </div>

        <div className="a-field" style={{ flex: '1 1 22rem' }}>
          <label htmlFor="n-url">رابط الراعي</label>
          <input
            id="n-url"
            className="a-in"
            dir="ltr"
            placeholder="https://"
            value={url}
            maxLength={300}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>

        <label className="a-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          تظهر للاعبين
        </label>

        <button type="button" className="a-btn" onClick={() => setPreview(true)} disabled={!category.trim()}>
          معاينة
        </button>
        <button className="a-btn go" type="submit" disabled={busy || !category.trim()}>
          {busy ? '…' : changesCategory ? 'حفظ وإظهارها للجميع' : 'حفظ'}
        </button>
        {msg && <p className={msg.ok ? 'a-ok' : 'a-err'}>{msg.text}</p>}
      </form>

      {preview && <NewCategoryNews news={shown} preview onClose={() => setPreview(false)} />}
    </>
  )
}
