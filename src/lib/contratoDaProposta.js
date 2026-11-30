// Dados que o contrato puxa sozinho do cliente e da proposta. Puro, para poder
// ser testado: a tela só aplica o resultado.
import { modelo1Calculo, modelo2Calculo } from './proposalCalculations.js';
import { numeroPorExtenso } from './numeroPorExtenso.js';

const arred = (v) => Math.round((Number(v) || 0) * 100) / 100;

function somaDias(iso, dias) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + dias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** "Rodovia CE-090, Itambé, Caucaia/CE, CEP 61602-755" — sem repetir o que já está no endereço. */
export function enderecoCompleto(cliente) {
  if (!cliente) return '';
  const base = (cliente.endereco ?? '').trim();
  const partes = [base];
  const cidadeUf = [cliente.cidade, cliente.estado].filter(Boolean).join('/');
  const jaTem = (t) => t && base.toLowerCase().includes(t.toLowerCase());
  if (cidadeUf && !jaTem(cliente.cidade)) partes.push(cidadeUf);
  if (cliente.cep && !jaTem(cliente.cep)) partes.push(`CEP ${cliente.cep}`);
  return partes.filter(Boolean).join(', ');
}

/** Qual modelo o cliente escolheu: "Anual" = Modelo 2 (continuado); "Pontual" = Modelo 1. */
export function modeloDaProposta(p) {
  const tem1 = Number(p.modelo1_valor_com_desconto) > 0;
  const tem2 = Number(p.modelo2_valor_com_desconto_mensal) > 0;
  if (p.servico_tipo === 'Anual' && tem2) return 'modelo2';
  if (p.servico_tipo === 'Pontual' && tem1) return 'modelo1';
  if (tem1 && !tem2) return 'modelo1';
  if (tem2 && !tem1) return 'modelo2';
  return p.servico_tipo === 'Anual' ? 'modelo2' : 'modelo1';
}

export function escopoPadrao(modelo, qtdElevadores) {
  const qtd = Number(qtdElevadores) || 0;
  const elevadores = qtd ? `${qtd} ${qtd === 1 ? 'elevador' : 'elevadores'}` : 'os elevadores';
  if (modelo === 'modelo2') {
    return `Serviço técnico continuado de consultoria em elevadores, abrangendo ${elevadores}: vistoria técnica, `
      + 'elaboração do RIA – Relatório de Inspeção Anual com emissão de ART, Plano de Correções e Melhorias e, durante toda '
      + 'a vigência, acompanhamento do Plano de Melhorias, análise de propostas de modernização, análise de contratos de '
      + 'manutenção e análise de orçamentos de peças de reposição.';
  }
  return `Serviço técnico pontual de consultoria em elevadores, abrangendo ${elevadores}: vistoria técnica, `
    + 'elaboração do RIA – Relatório de Inspeção Anual com emissão de ART e Plano de Correções e Melhorias.';
}

/**
 * Campos do contrato a partir da proposta escolhida. Respeita o modelo da
 * proposta e o valor como ela calcula (o Modelo 2 já é o valor total, não é
 * multiplicado por 12). hoje: 'AAAA-MM-DD'.
 */
export function dadosContratoDaProposta(p, { hoje }) {
  const modelo = modeloDaProposta(p);
  const calc = modelo === 'modelo2'
    ? modelo2Calculo({ valorComDescontoMensal: p.modelo2_valor_com_desconto_mensal, entradaPercentual: p.modelo2_entrada_percentual, parcelasRestante: p.modelo2_parcelas_restante })
    : modelo1Calculo({ valorComDesconto: p.modelo1_valor_com_desconto, entradaPercentual: p.modelo1_entrada_percentual, parcelasRestante: p.modelo1_parcelas_restante });
  const total = arred(modelo === 'modelo2' ? calc.valorAnual : calc.valorTotal);
  const entrada = arred(calc.entradaValor);
  const parcelas = Number(modelo === 'modelo2' ? p.modelo2_parcelas_restante : p.modelo1_parcelas_restante) || 0;
  const restante = arred(total - entrada);

  const dados = {
    modelo,
    escopo_servico: p.escopo || escopoPadrao(modelo, p.qtd_elevadores),
    responsavel_user_id: p.responsavel_user_id || '',
  };
  if (total > 0) {
    dados.valor_total = String(total);
    dados.valor_total_extenso = numeroPorExtenso(total);
  }
  if (entrada > 0) {
    dados.parcela1_valor = String(entrada);
    dados.parcela1_data = hoje;
  }
  if (restante > 0 && parcelas > 0) {
    dados.parcelas_mensais_quantidade = String(parcelas);
    dados.parcelas_mensais_inicio = somaDias(hoje, 30);
  } else if (restante > 0 && entrada === 0) {
    // Sem entrada e sem parcelas: tudo numa parcela só, na assinatura.
    dados.parcela1_valor = String(total);
    dados.parcela1_data = hoje;
  }
  return dados;
}

/** A proposta mais provável de virar este contrato: a aprovada mais recente, senão a em negociação. */
export function propostaParaContrato(propostas = []) {
  const vivas = propostas.filter((p) => !p.deleted_at);
  const recente = (lista) => [...lista].sort((a, b) => String(b.status_changed_at ?? b.created_at).localeCompare(String(a.status_changed_at ?? a.created_at)))[0];
  return recente(vivas.filter((p) => p.status === 'aprovada'))
    ?? recente(vivas.filter((p) => ['em_negociacao', 'enviada', 'visualizada'].includes(p.status)))
    ?? null;
}
