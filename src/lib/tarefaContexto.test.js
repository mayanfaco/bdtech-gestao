import { describe, it, expect } from 'vitest';
import { contextoTarefa, agruparRepetidas, resumoDocumento, resumoContato } from './tarefaContexto.js';

const cliente = { id: 'c1', nome: 'Condomínio Solar', contato_nome: 'Thiago', contato_cargo: 'Síndico', whatsapp: '85999990000' };

describe('contextoTarefa', () => {
  it('pega o cliente pela proposta quando a tarefa não tem cliente', () => {
    const ctx = contextoTarefa({
      origem_automacao: 'proposta_enviada_followup',
      proposals: { id: 'p1', numero: 12, data_proposta: '2026-11-10', titulo: 'Consultoria', valor_total: 4800, status: 'enviada', clients: cliente },
    });
    expect(ctx.nomeCliente).toBe('Condomínio Solar');
    expect(ctx.contatoNome).toBe('Thiago');
    expect(ctx.telefone).toBe('85999990000');
    expect(resumoDocumento(ctx.documento)).toBe('PROP-2026-0012 · Consultoria · R$ 4.800,00');
    expect(ctx.jaResolvida).toBeNull();
    expect(ctx.mensagemWhatsapp).toContain('Olá, Thiago.');
    expect(ctx.mensagemWhatsapp).toContain('PROP-2026-0012');
  });

  it('prefere o contato escolhido na proposta ao contato do cadastro', () => {
    const ctx = contextoTarefa({
      proposals: { id: 'p1', numero: 1, status: 'enviada', clients: cliente, client_contacts: { nome: 'Ana Lima', cargo: 'Administradora', telefone: '8533334444' } },
    });
    expect(resumoContato(ctx)).toBe('Ana Lima (Administradora) · 8533334444');
  });

  it('ignora um CNPJ digitado no campo de nome do contato', () => {
    const ctx = contextoTarefa({
      origem_automacao: 'proposta_enviada_followup',
      proposals: { id: 'p1', numero: 1, status: 'enviada', clients: cliente, client_contacts: { nome: '29.062.941/0001-31', telefone: '85 99129-3131' } },
    });
    expect(ctx.contatoNome).toBe('Thiago');
    expect(ctx.telefone).toBe('85999990000'); // o telefone do Thiago, não o do contato inválido
    expect(ctx.mensagemWhatsapp).toContain('Olá, Thiago.');
  });

  it('avisa quando a proposta já teve resposta', () => {
    const ctx = contextoTarefa({ origem_automacao: 'proposta_enviada_followup', proposals: { id: 'p1', numero: 1, status: 'aprovada', clients: cliente } });
    expect(ctx.jaResolvida).toMatch(/Aprovada/);
  });

  it('avisa quando o contrato já foi assinado', () => {
    const ctx = contextoTarefa({
      origem_automacao: 'contrato_aguardando_assinatura',
      contracts: { id: 'k1', numero: 3, data_inicio: '2026-11-01', status: 'assinado', contratante_nome: 'Edifício Mar', valor_total: 9000 },
    });
    expect(ctx.nomeCliente).toBe('Edifício Mar');
    expect(ctx.documento.rotulo).toBe('CONT-2026-0003');
    expect(ctx.jaResolvida).toMatch(/Assinado/);
  });

  it('funciona sem nenhum vínculo', () => {
    const ctx = contextoTarefa({ titulo: 'Ligar para o fornecedor', descricao: 'Pedir orçamento' });
    expect(ctx.nomeCliente).toBe('');
    expect(ctx.documento).toBeNull();
    expect(ctx.orientacao).toBe('Pedir orçamento');
  });
});

describe('agruparRepetidas', () => {
  it('junta tarefas automáticas iguais do mesmo contrato e mantém a mais antiga', () => {
    const r = agruparRepetidas([
      { id: 'a', origem_automacao: 'contrato_aguardando_assinatura', contract_id: 'k1', prazo: '2026-11-20' },
      { id: 'b', origem_automacao: 'contrato_aguardando_assinatura', contract_id: 'k1', prazo: '2026-11-17' },
      { id: 'c', origem_automacao: 'contrato_aguardando_assinatura', contract_id: 'k2', prazo: '2026-11-17' },
      { id: 'd', titulo: 'Manual', prazo: '2026-11-17' },
    ]);
    expect(r).toHaveLength(3);
    const k1 = r.find((t) => t.contract_id === 'k1');
    expect(k1.id).toBe('b');
    expect(k1.ids.sort()).toEqual(['a', 'b']);
  });
});
