import {
  createPayment,
  getPaymentsByUser,
  PENDING_STATUS_ID,
  type CreatePaymentParams,
  type PaymentResponse,
} from '../paymentService';
import { apiGet, apiPost } from '../api';

jest.mock('../api', () => ({
  apiGet: jest.fn(),
  apiPost: jest.fn(),
}));

const mockedApiGet = apiGet as jest.Mock;
const mockedApiPost = apiPost as jest.Mock;

function makeServerPayment(overrides: Partial<PaymentResponse> = {}): PaymentResponse {
  return {
    id: 'pay-1',
    userId: 'user-1',
    numberOfMonths: 3,
    referenceNumber: '12345678',
    bankName: 'Banesco',
    amountBs: 15075,
    amountUsd: 299,
    priceBcv: 5042,
    identification: 'V12345678',
    isDiscount: false,
    paidAt: '2026-12-13T12:00:00Z',
    statusId: PENDING_STATUS_ID,
    rejectionReasonId: null,
    rejectionMessage: null,
    approvedAt: null,
    rejectedAt: null,
    createdAt: '2026-12-13T12:00:00Z',
    updatedAt: '2026-12-13T12:00:00Z',
    deletedAt: null,
    user: {
      id: 'user-1',
      email: 'test@merki.app',
      authProvider: 'email',
      isPremium: false,
      isAnonymous: false,
      premiumUntil: null,
    },
    paymentStatus: {
      id: PENDING_STATUS_ID,
      name: 'pending',
      description: 'Pendiente',
    },
    rejectionReason: null,
    ...overrides,
  };
}

describe('paymentService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createPayment()', () => {
    const baseParams: CreatePaymentParams = {
      numberOfMonths: 3,
      referenceNumber: '99887766',
      bankName: 'Mercantil',
      amountBs: 150.75,
      amountUsd: 2.99,
      priceBcv: 50.42,
      identification: 'V12345678',
      isDiscount: true,
      paidAt: '2026-12-13T12:00:00Z',
    };

    it('converts amountBs, amountUsd, and priceBcv to integer cents, passes { retry: false }, and normalizes response via fromCents()', async () => {
      mockedApiPost.mockResolvedValueOnce({
        success: true,
        data: makeServerPayment({
          amountBs: 15075,
          amountUsd: 299,
          priceBcv: 5042,
        }),
      });

      const result = await createPayment(baseParams, 'user-1');

      expect(mockedApiPost).toHaveBeenCalledTimes(1);
      expect(mockedApiPost).toHaveBeenCalledWith(
        '/payments',
        'user-1',
        {
          numberOfMonths: 3,
          referenceNumber: '99887766',
          bankName: 'Mercantil',
          amountBs: 15075,
          amountUsd: 299,
          priceBcv: 5042,
          identification: 'V12345678',
          isDiscount: true,
          paidAt: '2026-12-13T12:00:00Z',
        },
        { retry: false }
      );

      expect(result.amountBs).toBe(150.75);
      expect(result.amountUsd).toBe(2.99);
      expect(result.priceBcv).toBe(50.42);
      expect(result.id).toBe('pay-1');
    });

    it('handles boundary values (0 and 1 cent / floating point precision like 19.99)', async () => {
      mockedApiPost.mockResolvedValueOnce({
        success: true,
        data: makeServerPayment({
          amountBs: 0,
          amountUsd: 1,
          priceBcv: 1999,
        }),
      });

      const result = await createPayment(
        {
          ...baseParams,
          amountBs: 0,
          amountUsd: 0.01,
          priceBcv: 19.99,
        },
        'user-1'
      );

      expect(mockedApiPost).toHaveBeenCalledWith(
        '/payments',
        'user-1',
        expect.objectContaining({
          amountBs: 0,
          amountUsd: 1,
          priceBcv: 1999,
        }),
        { retry: false }
      );
      expect(result.amountBs).toBe(0);
      expect(result.amountUsd).toBe(0.01);
      expect(result.priceBcv).toBe(19.99);
    });

    it('throws when API responds with success: false', async () => {
      mockedApiPost.mockResolvedValueOnce({
        success: false,
        data: null,
      });

      await expect(createPayment(baseParams, 'user-1')).rejects.toThrow(
        'Error al procesar el pago'
      );
    });
  });

  describe('getPaymentsByUser()', () => {
    it('fetches user payments without statusId and normalizes monetary fields via fromCents()', async () => {
      mockedApiGet.mockResolvedValueOnce({
        success: true,
        data: [
          makeServerPayment({
            id: 'pay-1',
            amountBs: 543215,
            amountUsd: 1000,
            priceBcv: 5432,
          }),
          makeServerPayment({
            id: 'pay-2',
            amountBs: 1,
            amountUsd: 0,
            priceBcv: 5000,
          }),
        ],
      });

      const payments = await getPaymentsByUser('user-1');

      expect(mockedApiGet).toHaveBeenCalledTimes(1);
      expect(mockedApiGet).toHaveBeenCalledWith('/payments/by-user/user-1', 'user-1');
      expect(payments).toHaveLength(2);
      expect(payments[0]).toMatchObject({
        id: 'pay-1',
        amountBs: 5432.15,
        amountUsd: 10,
        priceBcv: 54.32,
      });
      expect(payments[1]).toMatchObject({
        id: 'pay-2',
        amountBs: 0.01,
        amountUsd: 0,
        priceBcv: 50,
      });
    });

    it('appends optional statusId query parameter and normalizes monetary fields', async () => {
      mockedApiGet.mockResolvedValueOnce({
        success: true,
        data: [
          makeServerPayment({
            id: 'pay-pending',
            statusId: PENDING_STATUS_ID,
            amountBs: 25050,
            amountUsd: 500,
            priceBcv: 5010,
          }),
        ],
      });

      const payments = await getPaymentsByUser('user-42', PENDING_STATUS_ID);

      expect(mockedApiGet).toHaveBeenCalledWith(
        `/payments/by-user/user-42?statusId=${PENDING_STATUS_ID}`,
        'user-42'
      );
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({
        id: 'pay-pending',
        amountBs: 250.5,
        amountUsd: 5,
        priceBcv: 50.1,
      });
    });

    it('throws when API responds with success: false', async () => {
      mockedApiGet.mockResolvedValueOnce({
        success: false,
        data: [],
      });

      await expect(getPaymentsByUser('user-1')).rejects.toThrow('Error al obtener pagos');
    });
  });
});
