export { act, read, StudioRequestError, type RecordRow } from '../../../../frontend/src/api'
import { reactive } from 'vue'
import type { FeatureId } from './features'

export const live = import.meta.env.PROD ? import.meta.env.MODE !== 'prototype' : location.pathname.startsWith('/desktop/')
export const counts = reactive<Partial<Record<FeatureId, number>>>({})
