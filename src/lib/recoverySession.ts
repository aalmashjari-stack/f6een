import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * الاستعادة بعميلٍ مؤقّت لا يمسّ الحساب المفتوح (فحص ٢ يناير ٢٠٢٧).
 *
 * رابط الاستعادة يعمل في أيّ متصفّح، فرابطٌ من بريد غيرك كان يبدّل حسابك إلى
 * حسابه لحظةَ فتحه — ولو تركتَ الشاشة بقيت فيه، وما تشتريه يذهب إليه. فالرمز
 * يُتحقَّق منه في `temp` (ذاكرةٌ وحدها، لا تُحفظ)، ولا يدخل المتصفّح الحساب إلّا
 * بعد أن تُحفظ كلمةٌ جديدة والشاشة تسمّي بريده.
 */
type Client = Pick<SupabaseClient, 'auth'>

/** يتحقّق من رمز الرابط في العميل المؤقّت، ويُرجع هل نفع. */
export async function openRecovery(temp: Client, tokenHash: string): Promise<boolean> {
  const { data, error } = await temp.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash })
  return !error && !!data.session
}

/**
 * يحفظ الكلمة الجديدة ثمّ يُدخل المتصفّح الحساب. والكلمة تغيّرت ولو فشل الدخول
 * بعدها، فلا يُرمى فشلُه: يدخل اللاعب بها من شاشة الدخول.
 */
export async function finishRecovery(temp: Client, main: Client, password: string): Promise<void> {
  const { error } = await temp.auth.updateUser({ password })
  if (error) throw error
  const { data } = await temp.auth.getSession()
  if (!data.session) return
  const { access_token, refresh_token } = data.session
  await main.auth.setSession({ access_token, refresh_token }).catch(() => {})
}
