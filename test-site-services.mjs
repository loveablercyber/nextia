import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
const expect = (value) => ({
  toBe: (expected) => assert.equal(value, expected),
  toEqual: (expected) => assert.deepEqual(value, expected),
  toContain: (expected) => assert.ok(value.includes(expected), JSON.stringify(value)),
  toBeNull: () => assert.equal(value, null),
  toBeTruthy: () => assert.ok(value),
  not: { toContain: (expected) => assert.ok(!value.includes(expected), JSON.stringify(value)) },
});
import {
  addonEffectFor, availableSlots, clientSubdomainFromHost, entitledModules,
  normalizeBookingSettings, slugifySubdomain,
} from './site-services.js';

describe('Frente C — entitlements e módulos', () => {
  it('plano Salão nasce com contato, WhatsApp, páginas, mapa e agenda', () => {
    const modules = entitledModules({ planId: 'salao' });
    for (const code of ['site-pages', 'contact-form', 'whatsapp', 'maps', 'inbox', 'booking', 'gallery', 'team', 'analytics']) {
      expect(modules.has(code)).toBe(true);
    }
    expect(modules.has('blog')).toBe(false);
    expect(modules.has('catalog')).toBe(false);
  });
  it('add-on ativo soma módulos; sem add-on não ganha módulo de graça', () => {
    expect(entitledModules({ planId: 'start' }).has('booking')).toBe(false);
    expect(entitledModules({ planId: 'start', activeAddonCodes: ['addon-agendamento'] }).has('booking')).toBe(true);
    expect(entitledModules({ planId: 'salao', activeAddonCodes: ['addon-blog'] }).has('blog')).toBe(true);
  });
  it('segurança extra não amarra analytics (relatórios são do plano)', () => {
    expect(addonEffectFor('addon-seguranca-extra').modules).toEqual([]);
    expect(addonEffectFor('addon-logo-profissional').request).toBe('logo');
    expect(addonEffectFor('addon-bot-whatsapp').request).toBe('bot-whatsapp');
  });
});

describe('Frente C — subdomínio', () => {
  it('slugifica nome do negócio', () => {
    expect(slugifySubdomain('Salão da Ana & Cia')).toBe('salao-da-ana-cia');
    expect(slugifySubdomain('')).toBe('meu-site');
  });
  it('reconhece host de cliente e ignora hosts da plataforma', () => {
    expect(clientSubdomainFromHost('salao-da-ana.nextia.dev.br')).toBe('salao-da-ana');
    expect(clientSubdomainFromHost('teste.nextia.dev.br')).toBeNull();
    expect(clientSubdomainFromHost('nextia.dev.br')).toBeNull();
    expect(clientSubdomainFromHost('www.nextia.dev.br')).toBeNull();
  });
});

describe('Frente C — disponibilidade de agendamento', () => {
  const settings = normalizeBookingSettings({
    slotMinutes: 60,
    weeklyHours: { 3: [['09:00', '12:00']] },
    services: [{ name: 'Corte', durationMinutes: 60 }],
    professionals: [{ name: 'Ana' }],
  });
  it('gera horários do expediente e remove ocupados do profissional', () => {
    const slots = availableSlots(settings, '2026-12-23', [{
      professional_id: settings.professionals[0].id,
      starts_at: '2026-12-23T13:00:00.000Z', ends_at: '2026-12-23T14:00:00.000Z',
    }], { professionalId: settings.professionals[0].id, now: new Date('2026-12-22T12:00:00-03:00') });
    expect(slots.map((s) => s.time)).toEqual(['09:00', '11:00']);
  });
  it('dia sem expediente e agenda desligada não oferecem horário', () => {
    expect(availableSlots(settings, '2026-12-24', [], { now: new Date('2026-12-22T12:00:00-03:00') })).toEqual([]);
    expect(availableSlots({ ...settings, enabled: false }, '2026-12-23', [],
      { now: new Date('2026-12-22T12:00:00-03:00') })).toEqual([]);
  });
  it('normaliza serviços/profissionais inválidos com padrão seguro', () => {
    const config = normalizeBookingSettings({ services: [{ name: '' }], professionals: [''] });
    expect(config.services[0].name).toBe('Atendimento');
    expect(config.professionals[0].name).toBe('Equipe');
  });
});
