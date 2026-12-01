export type TimeWindow = { id: string; start: string; end: string };

export type DateException = { id: string; date: string; start: string; end: string; ruleId?: string };

export type DayRule = {
  exceptions?: DateException[];
  day: number; // 0 = domingo ... 6 = sábado
  ruleId?: string; // id da linha em BusinessRule (modo API)
  label: string;
  short: string;
  open: boolean;
  windows: TimeWindow[];
};

export type Service = {
  id: string;
  name: string;
  durationMin: number;
  price: number;
  active: boolean;
};

export type GeneralRules = {
  bufferMin: number;
  minAdvanceHours: number;
  bookingLimitDays: number;
  maxPerClientPerDay: number;
};

export type Appointment = { status?: 'cancelled'; cancelledAt?: string; cancelledBy?: 'customer' | 'admin'; cancelReason?: string; price?: number; date?: string; customerName?: string; customerPhone?: string; durationMin?: number; serviceName?: string; id: string; day: number; start: string; serviceId: string };

export type Conflict = { day: number; time: string; title: string; message: string; ids: string[] };
