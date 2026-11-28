import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TreeDetailModal } from './TreeDetailModal';
import { staticTrees } from '../../data/trees';
import { CARBONO_ID10, SERVICOS_ID10 } from '../../test/fixturesServicos';

const mocks = vi.hoisted(() => ({ useTreeProvenance: vi.fn(), useTreeServices: vi.fn(), useTreeCarbon: vi.fn() }));
vi.mock('../../hooks/useTreeProvenance', () => ({ useTreeProvenance: mocks.useTreeProvenance }));
vi.mock('../../hooks/useTreeServices', () => ({ useTreeServices: mocks.useTreeServices }));
vi.mock('../../hooks/useTreeCarbon', () => ({ useTreeCarbon: mocks.useTreeCarbon }));

beforeEach(() => {
  mocks.useTreeProvenance.mockReturnValue({ provenance: {}, loading: false, disponivel: true });
  mocks.useTreeServices.mockReturnValue({ servicos: SERVICOS_ID10, loading: false, indisponivel: false });
  mocks.useTreeCarbon.mockReturnValue({ carbono: CARBONO_ID10, loading: false, indisponivel: false });
});

describe('TreeDetailModal — serviços na aba Benefícios', () => {
  it('shows the quantitative services in the Benefícios tab and asks for them only while open', async () => {
    const arvore = { ...staticTrees[0], id: 10 };
    render(<TreeDetailModal arvore={arvore} isOpen onClose={vi.fn()} />);

    expect(mocks.useTreeServices).toHaveBeenCalledWith(10);
    await userEvent.click(screen.getByRole('tab', { name: /Benefícios/ }));

    const painel = screen.getByRole('tabpanel', { name: /Benefícios/ });
    const secao = within(painel).getByRole('region', { name: 'Serviços ecossistêmicos — valores quantitativos' });
    expect(within(secao).getByTestId('servico-pm10')).toHaveTextContent('121');
    expect(within(painel).getByText(/serviços ambientais quantitativos/)).toBeInTheDocument();
  });

  it('does not query services while closed', () => {
    render(<TreeDetailModal arvore={staticTrees[0]} isOpen={false} onClose={vi.fn()} />);
    expect(mocks.useTreeServices).toHaveBeenLastCalledWith(null);
  });
});

describe('TreeDetailModal — carbono na aba Crescimento', () => {
  it('shows biomass, carbon and CO₂e stocks at 10, 20 and 30 years next to DAP and height', async () => {
    const arvore = { ...staticTrees[0], id: 10 };
    render(<TreeDetailModal arvore={arvore} isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole('tab', { name: /Crescimento/ }));

    expect(mocks.useTreeCarbon).toHaveBeenLastCalledWith(10);
    const painel = screen.getByRole('tabpanel', { name: /Crescimento/ });
    expect(within(painel).getByRole('table', { name: 'Projeção de crescimento' })).toBeInTheDocument();
    const tabela = within(painel).getByRole('table', { name: 'Biomassa e carbono armazenados' });
    const linha = (nome: RegExp) => within(tabela).getByRole('row', { name: nome });
    expect(linha(/^Biomassa aérea/)).toHaveTextContent(/91.*329.*581/);
    expect(linha(/^Carbono armazenado/)).toHaveTextContent(/42,8.*155.*273/);
    expect(linha(/^CO₂ equivalente armazenado/)).toHaveTextContent(/157.*567.*1\.001/);
  });

  it('says it is an accumulated stock, not annual sequestration, with origin, confidence and limits', async () => {
    const arvore = { ...staticTrees[0], id: 10 };
    render(<TreeDetailModal arvore={arvore} isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole('tab', { name: /Crescimento/ }));
    const bloco = screen.getByTestId('carbono-armazenado');

    expect(bloco).toHaveTextContent('Não é sequestro anual: não divida pela idade nem some as idades.');
    expect(within(bloco).getByText('Cálculo estimado')).toBeInTheDocument();
    expect(bloco).toHaveTextContent('Confiança baixa (modelo florestal transferido à árvore urbana)');

    await userEvent.click(within(bloco).getByText('Método, fontes e limitações'));
    expect(bloco).toHaveTextContent('0,484 g/cm³, média observada da espécie');
    expect(bloco).toHaveTextContent('Não inclui raízes ou solo');
    expect(bloco).toHaveTextContent('CHAVE2014');
  });

  it('drops the duplicated 10-year stock tiles but keeps survival and expected CO₂e per seedling', async () => {
    const arvore = {
      ...staticTrees[0],
      id: 10,
      biomassa_aerea_10a_kg: 90.99,
      carbono_armazenado_10a_kg: 42.77,
      co2e_10a_kg: 156.81,
      sobrevivencia_10a_pct: 85,
      co2e_esperado_por_muda_10a_kg: 133.29,
    };
    render(<TreeDetailModal arvore={arvore} isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole('tab', { name: /Crescimento/ }));
    const painel = screen.getByRole('tabpanel', { name: /Crescimento/ });

    expect(painel.querySelector('[data-campo="biomassa_aerea_10a_kg"]')).toBeNull();
    expect(painel.querySelector('[data-campo="co2e_10a_kg"]')).toBeNull();
    expect(painel.querySelector('[data-campo="sobrevivencia_10a_pct"]')).not.toBeNull();
    expect(painel.querySelector('[data-campo="co2e_esperado_por_muda_10a_kg"]')).not.toBeNull();
  });

  it('shows "Não quantificado" for a missing stock, never zero', async () => {
    mocks.useTreeCarbon.mockReturnValue({
      carbono: { ...CARBONO_ID10, cenarios: CARBONO_ID10.cenarios.map(c => (c.idade_anos === 30 ? { ...c, carbono_kg: null } : c)) },
      loading: false,
      indisponivel: false,
    });
    const arvore = { ...staticTrees[0], id: 10 };
    render(<TreeDetailModal arvore={arvore} isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole('tab', { name: /Crescimento/ }));
    const tabela = screen.getByRole('table', { name: 'Biomassa e carbono armazenados' });

    expect(within(tabela).getByRole('row', { name: /^Carbono armazenado/ })).toHaveTextContent('Não quantificado');
  });
});
