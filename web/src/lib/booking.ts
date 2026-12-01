import type { Appointment, DayRule, GeneralRules, Service } from '../types';
import { dateKey, holidayName } from './holidays';
import { rulesForSunday, toHHMM, toMin } from './schedule';
export const isAddon = (s: Service) => s.id === 'sobrancelha' || s.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() === 'sobrancelha';
export function combineService(service: Service | undefined, addon?: Service): Service | undefined {
  if (!service?.active || isAddon(service)) return undefined;
  if (!addon) return service;
  if (!addon.active || !isAddon(addon)) return undefined;
  return { ...service, name: `${service.name} + ${addon.name}`, durationMin: service.durationMin + addon.durationMin, price: service.price + addon.price };
}
export function availableSlots(date: string, service: Service | undefined, rules: DayRule[], services: Service[], appointments: Appointment[], general: GeneralRules, now = new Date()): string[] {
  if (!service?.active || service.durationMin <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || holidayName(date) || date < dateKey(now)) return [];
  const max = new Date(now); max.setDate(max.getDate() + general.bookingLimitDays);
  if (date > dateKey(max)) return [];
  const day = new Date(`${date}T12:00:00`).getDay();
  const rule = rulesForSunday(rules, date).find(r => r.day === day);
  if (!rule?.open) return [];
  const result = new Set<string>();
  for (const w of rule.windows) {
    const candidates = new Set<number>();
    for (let start = Math.ceil(toMin(w.start) / 15) * 15; start + service.durationMin <= toMin(w.end); start += 15) candidates.add(start);
    for (const start of candidates) {
      if (start < toMin(w.start) || start + service.durationMin > toMin(w.end)) continue;
      const time = toHHMM(start);
      if (new Date(`${date}T${time}:00`).getTime() < now.getTime() + general.minAdvanceHours * 3600000) continue;
      const collision = appointments.some(a => {
        if (a.date !== date) return false;
        const aStart = toMin(a.start), aEnd = aStart + (a.durationMin ?? services.find(s => s.id === a.serviceId)?.durationMin ?? 0);
        return start < aEnd && start + service.durationMin > aStart;
      });
      if (!collision) result.add(time);
    }
  }
  return [...result].sort();
}
