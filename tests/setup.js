import { vi } from 'vitest'

// Exercise real classes without installing the extension's page-level singleton.
vi.mock('../src/ts/main', () => ({ VIM: {} }))
