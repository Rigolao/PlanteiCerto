import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ServicosEcossistemicos } from './ServicosEcossistemicos';
import { SERVICOS_ID10, SERVICOS_SEM_BVOC, SERVICOS_SO_MT } from '../../../test/fixturesServicos';

function renderizar(servicos = SERVICOS_ID10) {
  return render(<ServicosEcossistemicos servicos={servicos} loading={false} indisponivel={false} />);
}

describe('BVOC: valor estimado e classificação da espécie no mesmo lugar', () => {
  const MODELO_GENERICO = 'estimated_generic_model_MEGAN_R89';
  const comMetodo = (metodo_iso: string, metodo_mt: string) => ({
    ...SERVICOS_ID10,
    fatores: { ...SERVICOS_ID10.fatores!, metodo_iso, metodo_mt },
  });
  const desconhecida = {
    classe_bvoc: 'desconhecido' as const,
    evidencia_bvoc: 'Há somente referência de modelo ou evidência indireta.',
    confianca_bvoc: 'insuficiente para quantificação específica' as never,
    exibir_aviso_bvoc: true,
  };

  it('explains the indirect estimate next to an undetermined class, without the word "Desconhecida"', () => {
    render(
      <ServicosEcossistemicos servicos={comMetodo(MODELO_GENERICO, MODELO_GENERICO)} loading={false} indisponivel={false} classificacao={desconhecida} />,
    );

    expect(screen.getByTestId('base-valor-bvoc')).toHaveTextContent('Valor estimado por modelo indireto.');
    expect(screen.getByTestId('classificacao-bvoc')).toHaveTextContent('Classificação da espécie: não determinada.');
    expect(screen.getByTestId('classificacao-bvoc')).toHaveTextContent('Evidência limitada.');
    expect(screen.queryByText(/Desconhecida/)).not.toBeInTheDocument();
    expect(screen.getByText('Há somente referência de modelo ou evidência indireta.')).toBeInTheDocument();
  });

  it.each([
    ['published_species', 'itree_genus'],
    ['published_genus', 'published_species'],
    ['medição espécie; convertido (LMA)', 'mediana empírica da família'],
    ['published_table_especie_sinonimo_Chorisia', 'published_table_especie_sinonimo_Chorisia'],
  ])('does not call it indirect when a method uses species data (%s / %s)', (iso, mt) => {
    render(<ServicosEcossistemicos servicos={comMetodo(iso, mt)} loading={false} indisponivel={false} />);
    expect(screen.getByTestId('base-valor-bvoc')).toHaveTextContent('Valor estimado com dado publicado da espécie.');
  });

  it('names a determined class', () => {
    render(<ServicosEcossistemicos servicos={SERVICOS_ID10} loading={false} indisponivel={false} classificacao={{ classe_bvoc: 'moderado' }} />);
    expect(screen.getByTestId('classificacao-bvoc')).toHaveTextContent(/^Classificação da espécie: moderada\.$/);
  });

  it('does not describe an estimate when there is no value', () => {
    render(<ServicosEcossistemicos servicos={SERVICOS_SEM_BVOC} loading={false} indisponivel={false} classificacao={desconhecida} />);
    expect(screen.queryByTestId('base-valor-bvoc')).not.toBeInTheDocument();
    expect(screen.getByTestId('classificacao-bvoc')).toBeInTheDocument();
  });

  it('keeps the class visible when the scenarios are unavailable', () => {
    render(<ServicosEcossistemicos servicos={null} loading={false} indisponivel classificacao={{ classe_bvoc: 'alto' }} />);
    expect(screen.getByTestId('classificacao-bvoc')).toHaveTextContent('Classificação da espécie: alta.');
  });
});

describe('ServicosEcossistemicos', () => {
  it('opens on the 10-year scenario with PM, BVOC and OFP numbers and units', () => {
    renderizar();

    expect(screen.getByRole('button', { name: '10 anos' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('servico-pm10')).toHaveTextContent('121');
    expect(screen.getByTestId('servico-pm25')).toHaveTextContent('11,6');
    expect(screen.getByTestId('servico-bvoc')).toHaveTextContent('180');
    expect(screen.getByTestId('servico-ofp')).toHaveTextContent('1,91');
    expect(screen.getAllByText('g/árvore/ano').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('mg/árvore/h').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('g O₃-eq/árvore/h').length).toBeGreaterThanOrEqual(1);
  });

  it('switches every number when another age is chosen', async () => {
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: '30 anos' }));

    expect(screen.getByRole('button', { name: '30 anos' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '10 anos' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('servico-pm10')).toHaveTextContent('298');
    expect(screen.getByTestId('servico-bvoc')).toHaveTextContent('444');
    expect(screen.getByTestId('servico-ofp')).toHaveTextContent('4,69');
  });

  it('keeps the scientific caveats next to the numbers', () => {
    renderizar();

    expect(screen.getByText(/PM10 já inclui PM2,5\. Não somar as duas frações\./)).toBeInTheDocument();
    expect(screen.getByText(/OFP não é ozônio atmosférico efetivamente formado/)).toBeInTheDocument();
    expect(screen.getByText(/não pode ser multiplicada por 8\.760 h/)).toBeInTheDocument();
    expect(screen.getByText('Confiança do valor: baixa para aplicação à espécie/local')).toBeInTheDocument();
  });

  it('shows the 10/20/30 comparison table', () => {
    renderizar();

    const tabela = screen.getByRole('table', { name: /Comparação de serviços/ });
    const pm10 = within(tabela).getByRole('row', { name: /PM10 — remoção/ });
    expect(pm10).toHaveTextContent('121');
    expect(pm10).toHaveTextContent('228');
    expect(pm10).toHaveTextContent('298');
  });

  it('never shows zero for a species without BVOC quantification', () => {
    renderizar(SERVICOS_SEM_BVOC);

    expect(screen.getByTestId('servico-bvoc')).toHaveTextContent('Não quantificado');
    expect(screen.getByTestId('servico-ofp')).toHaveTextContent('Não quantificado');
    const tabela = screen.getByRole('table', { name: /Comparação de serviços/ });
    const isopreno = within(tabela).getByRole('row', { name: /^Isopreno\s*mg/ });
    expect(isopreno).toHaveTextContent('Não quantificado');
    expect(isopreno).not.toHaveTextContent(/\b0\b/);
  });

  it('shows monoterpenes and the partial OFP when isoprene is not quantified', () => {
    renderizar(SERVICOS_SO_MT);

    expect(screen.getByTestId('servico-bvoc')).toHaveTextContent('Não quantificado');
    expect(screen.getByTestId('servico-bvoc-parcial')).toHaveTextContent('Só monoterpenos: 2,92 mg/árvore/h');
    expect(screen.getByTestId('servico-bvoc-parcial')).toHaveTextContent('OFP parcial (só monoterpenos): 0,0118');
    expect(screen.getByRole('row', { name: /OFP parcial/ })).toBeInTheDocument();
  });

  it('says when the scenarios are unavailable or missing', () => {
    const { rerender } = render(<ServicosEcossistemicos servicos={null} loading={false} indisponivel />);
    expect(screen.getByText(/indisponíveis no momento/)).toBeInTheDocument();

    rerender(<ServicosEcossistemicos servicos={{ pm: [], fatores: null, bvoc: [] }} loading={false} indisponivel={false} />);
    expect(screen.getByText(/Sem cenários de serviços ecossistêmicos/)).toBeInTheDocument();

    rerender(<ServicosEcossistemicos servicos={null} loading indisponivel={false} />);
    expect(screen.getByText('Carregando cenários…')).toBeInTheDocument();
  });
});
