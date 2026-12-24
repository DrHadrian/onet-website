/** The pages of the staff area, in the order of the navigation. An area adds its own here. */
import type { TextKey } from './i18n/index.ts';
import type { Right } from './server/core/accounts.ts';

export interface StaffPage { href: string; label: TextKey; /** One of these is enough. */ rights: Right[] }

const PAGES: StaffPage[] = [
	{ href: '/staff', label: 'staff.applications', rights: ['view'] },
	{ href: '/staff/forms', label: 'staff.forms', rights: ['forms'] },
	{ href: '/staff/content', label: 'content.title', rights: ['content'] },
	{ href: '/staff/settings', label: 'staff.settings', rights: ['decide', 'settings'] }
];

export const staffPages = (rights: Right[]): StaffPage[] => PAGES.filter((page) => page.rights.some((right) => rights.includes(right)));
export const isStaffPath = (path: string): boolean => path === '/staff' || path.startsWith('/staff/');
