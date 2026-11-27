// =====================================================================
// AF STUDIO — public runtime config.
// The anon key is PUBLIC by design (protected by RLS). NEVER put the
// service_role key or any AI key here.
// =====================================================================
export const CONFIG = {
  SUPABASE_URL: 'https://iotgzyfqvsuefpqyhvrn.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_FZ7S_BL2m511mfRwRydFOg_uQHKtnCO',
  // Public URL of THIS site (email confirmation / reset links). Empty = detected automatically
  // from the address the site is opened at, so it works under any repository name or domain.
  SITE_URL: '',
  FEATURES: {
    // 'auto' = show the Google button only if the Google provider is enabled in Supabase Auth
    googleOAuth: 'auto',
  },
  LIMITS: {
    uploadMB: 50,
    avatarMB: 2,
    imageMB: 15,
  },
  // 2B: no personal contacts in the public interface. The studio is reached through Messages inside
  // the platform. Fill these only with official brand contacts (empty = hidden everywhere).
  CONTACTS: {
    email: '',
    telegram: '',
    phone: '',
  },
};

export const isConfigured = () =>
  !CONFIG.SUPABASE_URL.includes('YOUR-PROJECT') && !CONFIG.SUPABASE_ANON_KEY.includes('YOUR-');

const detectedBase = () => location.origin + location.pathname.replace(/[^/]*$/, '');
export const siteUrl = (path = '') => (CONFIG.SITE_URL || detectedBase()).replace(/\/$/, '') + '/' + path.replace(/^\//, '');
