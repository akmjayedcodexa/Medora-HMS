import { api } from './api';
import type {
  Invoice,
  InvoiceCreatePayload,
  InvoiceDetail,
  InvoiceSummary,
  InvoiceUpdatePayload,
  ListResult,
  PageMeta,
  PaymentHistory,
  PaymentMethod,
} from '../types';

export const invoicesApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/invoices', { params });
    return {
      data: data.data as Invoice[],
      meta: data.meta as PageMeta & { summary: InvoiceSummary },
    };
  },
  async get(id: number) {
    const { data } = await api.get(`/invoices/${id}`);
    return data.data as InvoiceDetail;
  },
  async create(payload: InvoiceCreatePayload) {
    const { data } = await api.post('/invoices', payload);
    return data.data as InvoiceDetail;
  },
  async update(id: number, payload: InvoiceUpdatePayload) {
    const { data } = await api.put(`/invoices/${id}`, payload);
    return data.data as InvoiceDetail;
  },
  async pay(id: number, payload: { paymentMethod: PaymentMethod; reference?: string | null }) {
    const { data } = await api.post(`/invoices/${id}/pay`, payload);
    return data.data as InvoiceDetail;
  },
  async remove(id: number) {
    await api.delete(`/invoices/${id}`);
  },
  async payments(params: Record<string, unknown>) {
    const { data } = await api.get('/invoices/payments', { params });
    return {
      data: data.data as PaymentHistory[],
      meta: data.meta as PageMeta & { totalCollected: string },
    } satisfies ListResult<PaymentHistory> & { meta: PageMeta & { totalCollected: string } };
  },
};
