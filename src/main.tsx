import { initializeLocale } from './i18n/locale'

// Catalog metadata and static UI labels use the language selected before these modules load.
void initializeLocale(import.meta.env.VITE_MOTION_CLOUD === 'true').then(() => import('./bootstrap'))
