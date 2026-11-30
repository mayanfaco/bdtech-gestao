import { describe, it, expect } from 'vitest';
import { dadosContratoDaProposta, enderecoCompleto, modeloDaProposta, propostaParaContrato } from './contratoDaProposta.js';

// Dados reais da proposta nº 60 — Associação Jardins Boulevard.
const jardins = {
  servico_tipo: 'Pontual', qtd_elevadores: 1, tipo_precificacao: 'modelo_fixo',
  modelo1_valor_com_desconto: 1500, modelo1_entrada_percentual: 50, modelo1_parcelas_restante: 1,
  modelo2_valor_com_desconto_mensal: 3000, modelo2_entrada_percentual: 33, modelo2_parcelas_restante: 11,
  responsavel_user_id: 'u1',
};

describe('contrato a partir da proposta', () => {
  it('Jardins Boulevard: Modelo 1, R$ 1.500, 50% de entrada e 1 parcela', () => {
    const d = dadosContratoDaProposta(jardins, { hoje: '2026-11-30' });
    expect(d.modelo).toBe('modelo1');
    expect(d.valor_total).toBe('1500');
    expect(d.valor_total_extenso).toBe('mil e quinhentos reais');
    expect(d.parcela1_valor).toBe('750');
    expect(d.parcela1_data).toBe('2026-11-30');
    expect(d.parcelas_mensais_quantidade).toBe('1');
    expect(d.parcelas_mensais_inicio).toBe('2026-12-30');
    expect(d.escopo_servico).toMatch(/pontual.*1 elevador:/);
    expect(d.responsavel_user_id).toBe('u1');
  });

  it('Modelo 2 usa o valor total, sem multiplicar por 12', () => {
    const d = dadosContratoDaProposta({ ...jardins, servico_tipo: 'Anual' }, { hoje: '2026-11-30' });
    expect(d.modelo).toBe('modelo2');
    expect(d.valor_total).toBe('3000');
    expect(d.parcela1_valor).toBe('990');
    expect(d.parcelas_mensais_quantidade).toBe('11');
  });

  it('escolhe o modelo que tem valor quando a proposta só tem um', () => {
    expect(modeloDaProposta({ servico_tipo: 'Anual', modelo1_valor_com_desconto: 3600 })).toBe('modelo1');
    expect(modeloDaProposta({ servico_tipo: 'Pontual', modelo2_valor_com_desconto_mensal: 3000 })).toBe('modelo2');
  });

  it('sem entrada nem parcelas: valor inteiro na assinatura', () => {
    const d = dadosContratoDaProposta({ servico_tipo: 'Pontual', modelo1_valor_com_desconto: 1600 }, { hoje: '2026-11-30' });
    expect(d.parcela1_valor).toBe('1600');
    expect(d.parcelas_mensais_quantidade).toBeUndefined();
  });
});

describe('endereço completo do cliente', () => {
  it('junta cidade, UF e CEP sem repetir', () => {
    expect(enderecoCompleto({ endereco: 'Rodovia CE-090, Itambé', cidade: 'Caucaia', estado: 'CE', cep: '61602-755' }))
      .toBe('Rodovia CE-090, Itambé, Caucaia/CE, CEP 61602-755');
    expect(enderecoCompleto({ endereco: 'Rua X, 10, Fortaleza/CE', cidade: 'Fortaleza', estado: 'CE' })).toBe('Rua X, 10, Fortaleza/CE');
  });
});

describe('qual proposta ligar ao contrato', () => {
  it('prefere a aprovada mais recente, depois a em negociação', () => {
    const ps = [
      { id: 'a', status: 'em_negociacao', status_changed_at: '2026-11-24' },
      { id: 'b', status: 'aprovada', status_changed_at: '2026-10-01' },
      { id: 'c', status: 'recusada', status_changed_at: '2026-11-25' },
    ];
    expect(propostaParaContrato(ps).id).toBe('b');
    expect(propostaParaContrato(ps.filter((p) => p.id !== 'b')).id).toBe('a');
    expect(propostaParaContrato([])).toBeNull();
  });
});
