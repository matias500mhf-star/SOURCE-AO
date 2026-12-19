/**
 * OpenAPI 3.1.0 Specification for Source AO Enterprise Gateway
 * Designed for https://comercialhmatiasps.com/source-ao/index.html
 */

export const SOURCE_AO_OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'Source AO Commercial Integration API',
    version: '2.9.0',
    description:
      'Official API contract and commercial endpoints for the Source AO web portal and game engine at https://comercialhmatiasps.com/source-ao/index.html. Provides user authentication, bi-directional delta synchronization, Server-Sent Events (SSE) real-time streaming, and persistent database storage.',
    contact: {
      name: 'Matias H. PS (Lead Developer)',
      email: 'matias500.MHF@gmail.com',
      url: 'https://comercialhmatiasps.com',
    },
    license: {
      name: 'Proprietary / Commercial H. Matias PS',
      url: 'https://comercialhmatiasps.com/source-ao/license',
    },
  },
  servers: [
    {
      url: '/',
      description: 'Current Source AO Gateway Server',
    },
    {
      url: 'https://ais-dev-klp6jziehsza4z3z7zv267-909690239559.europe-west2.run.app',
      description: 'Development Sandbox Environment',
    },
    {
      url: 'https://ais-pre-klp6jziehsza4z3z7zv267-909690239559.europe-west2.run.app',
      description: 'Production Staging Environment',
    },
  ],
  tags: [
    { name: 'Source AO Search & Sourcing', description: 'Technical material search, intelligence plans, and procurement missions in Angola' },
    { name: 'Sourcing Requests (RFQ)', description: 'Submission, tracking, and proposal management for Requests for Quotation' },
    { name: 'Website Forms', description: 'Unified website form ingestion (contact, quote, supplier onboarding) and conversion to RFQ' },
    { name: 'GitHub PR #327 Bridge', description: 'Public GitHub Pull Request inspection and development runtime configuration bridge' },
    { name: 'Opportunities & Tenders', description: 'Live sourcing radar and public tender opportunities in Angola' },
    { name: 'Authentication & API Keys', description: 'User login, registration, and commercial API Keys for comercialhmatiasps.com' },
    { name: 'Real-Time Updates', description: 'Server-Sent Events (SSE) streaming for new RFQs, quotes, and radar alerts' },
    { name: 'Data Synchronization', description: 'Delta push/pull sync with versioning for catalog, radar, and procurement lists' },
    { name: 'System & Health', description: 'Health check (/health, /api/health) and telemetry' },
  ],
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: 'apiKey',
        in: 'header',
        name: 'x-api-key',
        description: 'Commercial API Key issued for comercialhmatiasps.com client access',
      },
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT/Token',
        description: 'Session bearer token returned by /api/auth/login or /api/auth/register',
      },
    },
    schemas: {
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', example: 'usr_matias_admin_01' },
          username: { type: 'string', example: 'matias_admin' },
          email: { type: 'string', format: 'email', example: 'matias500.MHF@gmail.com' },
          role: { type: 'string', enum: ['player', 'developer', 'admin'], example: 'admin' },
          displayName: { type: 'string', example: 'Matias H. PS' },
          avatarUrl: { type: 'string', format: 'uri', example: 'https://api.dicebear.com/7.x/bottts/svg?seed=matias' },
          createdAt: { type: 'string', format: 'date-time' },
          lastLoginAt: { type: 'string', format: 'date-time' },
        },
      },
      Character: {
        type: 'object',
        properties: {
          id: { type: 'string', example: 'char_matias_hero' },
          userId: { type: 'string', example: 'usr_matias_admin_01' },
          name: { type: 'string', example: 'Don Matias' },
          characterClass: {
            type: 'string',
            enum: ['Guerrero', 'Mago', 'Paladín', 'Clérigo', 'Cazador', 'Ladrón'],
            example: 'Paladín',
          },
          level: { type: 'integer', minimum: 1, maximum: 60, example: 50 },
          experience: { type: 'integer', example: 2500000 },
          gold: { type: 'integer', example: 1540000 },
          health: {
            type: 'object',
            properties: { current: { type: 'integer', example: 480 }, max: { type: 'integer', example: 480 } },
          },
          mana: {
            type: 'object',
            properties: { current: { type: 'integer', example: 1200 }, max: { type: 'integer', example: 1200 } },
          },
          position: {
            type: 'object',
            properties: {
              map: { type: 'string', example: 'Ullathorpe Ciudad' },
              x: { type: 'integer', example: 50 },
              y: { type: 'integer', example: 48 },
            },
          },
          inventory: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                quantity: { type: 'integer' },
                equipped: { type: 'boolean' },
              },
            },
          },
          revision: { type: 'integer', example: 104 },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      SyncPushPayload: {
        type: 'object',
        required: ['collection', 'items'],
        properties: {
          collection: { type: 'string', example: 'characters' },
          items: {
            type: 'array',
            items: { type: 'object', properties: { id: { type: 'string' } }, additionalProperties: true },
          },
          conflictResolution: {
            type: 'string',
            enum: ['merge', 'client_wins', 'server_wins'],
            default: 'merge',
            example: 'merge',
          },
          clientTimestamp: { type: 'string', format: 'date-time' },
        },
      },
      SyncPullResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          collection: { type: 'string', example: 'characters' },
          sinceRevision: { type: 'integer', example: 100 },
          latestRevision: { type: 'integer', example: 105 },
          serverTimestamp: { type: 'string', format: 'date-time' },
          items: { type: 'array', items: { type: 'object' } },
        },
      },
      ApiKey: {
        type: 'object',
        properties: {
          id: { type: 'string', example: 'key_live_default_01' },
          key: { type: 'string', example: 'sao_live_comercial_matias_9948271' },
          name: { type: 'string', example: 'Comercial H Matias PS Production Key' },
          scopes: {
            type: 'array',
            items: { type: 'string' },
            example: ['auth:users', 'sync:read', 'sync:write', 'realtime:stream', 'realtime:broadcast'],
          },
          createdAt: { type: 'string', format: 'date-time' },
          lastUsedAt: { type: 'string', format: 'date-time' },
        },
      },
      RealtimeBroadcastPayload: {
        type: 'object',
        required: ['message'],
        properties: {
          message: { type: 'string', example: 'Torneo Abierto de Gladiadores iniciado' },
          eventType: { type: 'string', default: 'world_event', example: 'world_event' },
          channel: { type: 'string', default: 'global', example: 'global' },
          payload: { type: 'object', additionalProperties: true },
        },
      },
      ApiResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          message: { type: 'string' },
          error: { type: 'string' },
        },
      },
    },
  },
  paths: {
    '/api/search': {
      get: {
        tags: ['Source AO Search & Sourcing'],
        summary: 'Pesquisa técnica de materiais e fornecedores em Angola',
        description: 'Endpoint oficial consumido por data-engine.js e verified-results.js. Pesquisa famílias de catálogo, marcas e fornecedores verificados em Angola.',
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string', example: 'cinta PP 9mm' }, description: 'Termo de pesquisa de materiais ou fornecedores' },
          { name: 'location', in: 'query', schema: { type: 'string', default: 'Luanda', example: 'Luanda' }, description: 'Localidade de entrega em Angola' },
        ],
        responses: {
          200: {
            description: 'Resultados estruturados de pesquisa com estado de evidência',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    query: { type: 'string' },
                    location: { type: 'string' },
                    category: { type: 'object' },
                    matches: { type: 'array', items: { type: 'object' } },
                    best: { type: 'object' },
                    best_status: { type: 'string', enum: ['in_stock_confirmed', 'supplier_confirmed', 'source_checked', 'recently_seen', 'supplier_candidate', 'discovered'] },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/search-intelligence': {
      get: {
        tags: ['Source AO Search & Sourcing'],
        summary: 'Plano de inteligência e variantes de pesquisa',
        description: 'Endpoint consumido por api-client.js. Analisa a especificação técnica (medidas, potência, pureza) e gera variantes de busca.',
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string', example: 'formol 37% 1L urgente' } },
          { name: 'location', in: 'query', schema: { type: 'string', default: 'Luanda' } },
          { name: 'needed_by', in: 'query', schema: { type: 'string', enum: ['normal', 'urgent', 'this week'] } },
          { name: 'quantity', in: 'query', schema: { type: 'string', example: '1' } },
        ],
        responses: {
          200: {
            description: 'Plano técnico com especificações interpretadas e variantes',
            content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' }, plan: { type: 'object' } } } } },
          },
        },
      },
    },
    '/api/procurement-mission': {
      get: {
        tags: ['Source AO Search & Sourcing'],
        summary: 'Etapas da missão de procurement',
        description: 'Estrutura as etapas para execução comercial do sourcing com a HMATIAS em Angola.',
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string', example: 'ar condicionado 24000 BTU' } },
          { name: 'location', in: 'query', schema: { type: 'string', default: 'Luanda' } },
        ],
        responses: {
          200: {
            description: 'Missão estruturada de compras e prontidão de cotação',
            content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' }, mission: { type: 'object' } } } } },
          },
        },
      },
    },
    '/api/search/grounding': {
      post: {
        tags: ['Source AO Search & Sourcing'],
        summary: 'Pesquisa Web ao vivo em Angola com Google Search Grounding',
        description: 'Utiliza o modelo gemini-4-hydrogen com ferramenta google_search para obter informação atualizada de mercado, especificações técnicas e fornecedores com citações de fontes.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['query'],
                properties: {
                  query: { type: 'string', example: 'manutenção industrial AVAC Luanda' },
                  location: { type: 'string', default: 'Luanda', example: 'Luanda' },
                  serviceArea: { type: 'string', example: 'Manutenção de instalações' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Resumo fundamentado em pesquisa Web e URLs de citação verificados',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    model: { type: 'string', example: 'gemini-4-hydrogen' },
                    summary: { type: 'string' },
                    sources: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          title: { type: 'string' },
                          url: { type: 'string', format: 'uri' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/opportunities': {
      get: {
        tags: ['Opportunities & Tenders'],
        summary: 'Radar de oportunidades e RFQs públicas em Angola',
        description: 'Lista concursos, pedidos de cotação e sinais comerciais com ligação à fonte de dados.',
        responses: {
          200: {
            description: 'Oportunidades ativas em Angola',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    count: { type: 'integer' },
                    opportunities: { type: 'array', items: { type: 'object' } },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/sourcing-requests': {
      post: {
        tags: ['Sourcing Requests (RFQ)'],
        summary: 'Registar pedido de cotação estruturado (RFQ)',
        description: 'Endpoint oficial acionado pelo formulário rfq.html / rfq.js. Regista os produtos, entrega em Angola e contactos para proposta comercial da HMATIAS.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['client_token', 'items', 'delivery', 'contact'],
                properties: {
                  client_token: { type: 'string', example: '89f3a1bcde45210987654321fedcba09' },
                  items: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        name: { type: 'string', example: 'Cinta PP 9 mm' },
                        quantity: { type: 'number', example: 5 },
                        unit: { type: 'string', example: 'rolo' },
                      },
                    },
                  },
                  delivery: {
                    type: 'object',
                    properties: {
                      location: { type: 'string', example: 'Viana, Luanda' },
                      urgency: { type: 'string', example: 'urgent' },
                    },
                  },
                  contact: {
                    type: 'object',
                    properties: {
                      name: { type: 'string', example: 'Matias Silva' },
                      email: { type: 'string', example: 'compras@empresa.co.ao' },
                      phone: { type: 'string', example: '+244 948 806 673' },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'RFQ registada com referência e caminho de acompanhamento privado',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean', example: true },
                    request: {
                      type: 'object',
                      properties: {
                        id: { type: 'string', example: 'sr_e4a8b1c9027f' },
                        reference: { type: 'string', example: 'RFQ-AO-2026-0043' },
                        status: { type: 'string', example: 'received' },
                        rfq_version: { type: 'integer', example: 1 },
                        status_path: { type: 'string', example: '/api/sourcing-requests/sr_e4a8b1c9027f?token=...' },
                        created_at: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      get: {
        tags: ['Sourcing Requests (RFQ)'],
        summary: 'Listar todos os pedidos RFQ (Gestão Comercial HMATIAS)',
        responses: {
          200: {
            description: 'Lista de pedidos de cotação registados',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/sourcing-requests/{id}': {
      get: {
        tags: ['Sourcing Requests (RFQ)'],
        summary: 'Acompanhar pedido de cotação privado (track.html)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'token', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          200: {
            description: 'Detalhes do pedido, propostas da HMATIAS e linha do tempo de validação',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
      patch: {
        tags: ['Sourcing Requests (RFQ)'],
        summary: 'Atualizar estado do pedido RFQ (equipa comercial HMATIAS)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: {
                    type: 'string',
                    enum: [
                      'received',
                      'triage',
                      'validating_specs',
                      'checking_suppliers',
                      'sourcing',
                      'verifying',
                      'verified',
                      'proposal_ready',
                      'quoted',
                      'awarded',
                      'purchased',
                      'delivered',
                      'completed',
                      'closed',
                    ],
                    example: 'proposal_ready',
                  },
                  note: { type: 'string', example: 'Proposta comercial formal preparada e disponível.' },
                  proposal: {
                    type: 'object',
                    properties: {
                      supplier_name: { type: 'string', example: 'HMATIAS Supply Angola' },
                      total_kz: { type: 'number', example: 185000 },
                      lead_time_days: { type: 'integer', example: 2 },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Estado atualizado e evento SSE emitido',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/sourcing-requests/{id}/approve-proposal': {
      post: {
        tags: ['Sourcing Requests (RFQ)'],
        summary: 'Aprovar proposta comercial e emitir Ordem de Compra (PO) automaticamente',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  proposalIndex: { type: 'integer', default: 0 },
                  note: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'RFQ adjudicada (awarded) e Ordem de Compra PO-AO-2026-XXXX emitida',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/sourcing/commercial-order': {
      post: {
        tags: ['Website Forms', 'Sourcing Requests (RFQ)'],
        summary: 'Registar Pedido Comercial do website (PEDIDO COMERCIAL)',
        description: 'Regista o Pedido Comercial completo com validação de consentimento e dados sensíveis, emitindo referência RFQ-AO-2026-XXXX apenas após persistência confirmada.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['nome', 'telefone', 'area_servico', 'local', 'descricao', 'consent'],
                properties: {
                  nome: { type: 'string', example: 'Henrique Fernandes Matias' },
                  empresa: { type: 'string', example: 'Prestacao de Servicos e Construcao Civil' },
                  email: { type: 'string', format: 'email', example: 'geral@comercialhmatiasps.com' },
                  telefone: { type: 'string', example: '+244948806673' },
                  area_servico: { type: 'string', example: 'Manutenção de instalações' },
                  local: { type: 'string', example: 'Luanda' },
                  prazo: { type: 'string', example: 'Esta semana' },
                  descricao: { type: 'string', example: 'Manutenção preventiva de sistemas de climatização e quadros elétricos.' },
                  consent: { type: 'boolean', example: true },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Pedido comercial confirmado com referências RFQ e Formulário',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean', example: true },
                    confirmed: { type: 'boolean', example: true },
                    reference: { type: 'string', example: 'RFQ-AO-2026-0045' },
                    formReference: { type: 'string', example: 'FRM-AO-2026-0012' },
                    trackingPath: { type: 'string' },
                    notice: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/website-leads/config': {
      get: {
        tags: ['Website Forms', 'GitHub PR #327 Bridge'],
        summary: 'Configuração de captação de leads do website (PR #327)',
        description: 'Retorna estado de ativação e suporte opcional de verificação Turnstile consumido por website-lead-intake.js.',
        responses: {
          200: {
            description: 'Configuração de website-leads',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/website-leads': {
      post: {
        tags: ['Website Forms', 'GitHub PR #327 Bridge'],
        summary: 'Ingestão compatível com website-lead-intake.js (PR #327)',
        description: 'Recebe pedidos de contacto, negócio, agendamento, limpeza ou fornecimento no formato exato de website-lead-intake.js, persistindo e devolvendo { saved: true, reference: "HM-YYYYMMDD-XXXXXXXX" }.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'consent'],
                properties: {
                  kind: { type: 'string', enum: ['contact', 'business', 'appointment', 'clean', 'supply'], default: 'contact' },
                  name: { type: 'string', example: 'Henrique Fernandes Matias' },
                  company: { type: 'string' },
                  phone: { type: 'string', example: '+244948806673' },
                  email: { type: 'string', format: 'email' },
                  service: { type: 'string', example: 'Manutenção de instalações' },
                  location: { type: 'string', example: 'Luanda' },
                  details: { type: 'string' },
                  consent: { type: 'boolean', example: true },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Pedido confirmado com referência HM-YYYYMMDD-XXXXXXXX e RFQ associada',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/forms/submit': {
      post: {
        tags: ['Website Forms'],
        summary: 'Submeter formulário do website (contacto, orçamento, adesão de fornecedor)',
        description: 'Ingere formulários HTML/JSON de comercialhmatiasps.com com proteção honeypot, notificação SSE em tempo real e conversão opcional para RFQ.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  formType: { type: 'string', enum: ['contact', 'quote', 'supplier_onboarding', 'catalog_inquiry', 'rfq'], default: 'contact' },
                  name: { type: 'string', example: 'Carlos Domingos' },
                  company: { type: 'string', example: 'Construtora Viana Sul, Lda' },
                  email: { type: 'string', format: 'email', example: 'compras@vianasul.ao' },
                  phone: { type: 'string', example: '+244 923 441 900' },
                  location: { type: 'string', example: 'Viana, Luanda' },
                  subject: { type: 'string', example: 'Pedido de cotação' },
                  message: { type: 'string', example: 'Necessitamos cotação para cinta PP 9mm.' },
                  sourcePage: { type: 'string', example: '/source-ao/index.html' },
                  autoCreateRfq: { type: 'boolean', default: false },
                  website: { type: 'string', description: 'Honeypot anti-spam field (must remain empty)' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Formulário registado com referência oficial FRM-AO-2026-XXXX',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/forms/submissions': {
      get: {
        tags: ['Website Forms'],
        summary: 'Listar submissões de formulários capturados do website',
        parameters: [
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 100 } },
          { name: 'formType', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          200: {
            description: 'Lista de formulários submetidos',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/forms/submissions/export': {
      get: {
        tags: ['Website Forms'],
        summary: 'Exportar submissões de formulários do website em CSV (UTF-8 BOM)',
        responses: {
          200: {
            description: 'Ficheiro CSV de formulários',
            content: { 'text/csv': { schema: { type: 'string' } } },
          },
        },
      },
    },
    '/api/forms/submissions/{id}': {
      patch: {
        tags: ['Website Forms'],
        summary: 'Atualizar estado de uma submissão de formulário',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Submissão atualizada', content: { 'application/json': { schema: { type: 'object' } } } },
        },
      },
    },
    '/api/forms/submissions/{id}/convert-to-rfq': {
      post: {
        tags: ['Website Forms'],
        summary: 'Converter submissão de formulário em pedido RFQ rastreável',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          201: { description: 'Pedido RFQ criado e associado ao formulário', content: { 'application/json': { schema: { type: 'object' } } } },
        },
      },
    },
    '/api/github/pr': {
      get: {
        tags: ['GitHub PR #327 Bridge'],
        summary: 'Inspecionar Pull Request público do GitHub (ex.: PR #327) e ficheiros alterados',
        parameters: [
          { name: 'repo', in: 'query', required: false, schema: { type: 'string', example: 'owner/site-source-ao' }, description: 'Slug owner/repo ou URL completo do PR no GitHub' },
          { name: 'pr', in: 'query', required: false, schema: { type: 'integer', default: 327 }, description: 'Número do Pull Request' },
        ],
        responses: {
          200: { description: 'Metadados do PR, diffs dos ficheiros e diagnóstico de integração com Source AO / RFQ / Formulários', content: { 'application/json': { schema: { type: 'object' } } } },
        },
      },
    },
    '/api/github/file': {
      get: {
        tags: ['GitHub PR #327 Bridge'],
        summary: 'Ler conteúdo bruto de um ficheiro de repositório público no GitHub e validar referências da API',
        parameters: [
          { name: 'repo', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'ref', in: 'query', required: false, schema: { type: 'string', default: 'main' } },
          { name: 'path', in: 'query', required: true, schema: { type: 'string', example: 'source-ao/runtime-config.js' } },
        ],
        responses: {
          200: { description: 'Conteúdo do ficheiro e análise de compatibilidade', content: { 'application/json': { schema: { type: 'object' } } } },
        },
      },
    },
    '/api/catalog': {
      get: {
        tags: ['Source AO Search & Sourcing'],
        summary: 'Catálogo técnico completo e taxonomia de Angola',
        responses: {
          200: {
            description: 'Lista de itens de catálogo e famílias taxonómicas',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/source-ao/catalog': {
      get: {
        tags: ['Source AO Search & Sourcing', 'GitHub PR #327 Bridge'],
        summary: 'Alias oficial PR #327 para o catálogo público Source AO (items + taxonomy)',
        responses: {
          200: {
            description: 'Catálogo Source AO compatível com api-client.js e SourceAoRfqForm.astro',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/automation/status': {
      get: {
        tags: ['Opportunities & Tenders', 'GitHub PR #327 Bridge'],
        summary: 'Estado da automação do Radar de Oportunidades (opportunity-radar.js)',
        responses: {
          200: {
            description: 'Estado atual e contagem de oportunidades monitorizadas',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/public-intake/config': {
      get: {
        tags: ['Website Forms', 'Sourcing Requests (RFQ)', 'GitHub PR #327 Bridge'],
        summary: 'Configuração pública de submissão para rfq.js e partner-application.js',
        responses: {
          200: {
            description: 'Capacidades de submissão e estado opcional de verificação Turnstile',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/partner-applications': {
      get: {
        tags: ['Website Forms', 'GitHub PR #327 Bridge'],
        summary: 'Listar candidaturas de parceiros e fornecedores',
        responses: {
          200: { description: 'Lista de candidaturas registadas', content: { 'application/json': { schema: { type: 'object' } } } },
        },
      },
      post: {
        tags: ['Website Forms', 'GitHub PR #327 Bridge'],
        summary: 'Registar candidatura de parceiro/fornecedor (source-ao/partner-application.js)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['registration_number', 'capabilities', 'privacy_consent'],
                properties: {
                  company_name: { type: 'string' },
                  registration_number: { type: 'string', example: '5001578065' },
                  partner_type: { type: 'string', example: 'supplier' },
                  country_code: { type: 'string', example: 'AO' },
                  email: { type: 'string', format: 'email' },
                  whatsapp: { type: 'string' },
                  capabilities: { type: 'array', items: { type: 'string' } },
                  privacy_consent: { type: 'boolean', example: true },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Candidatura registada com referência PRT-AO-2026-XXXX', content: { 'application/json': { schema: { type: 'object' } } } },
        },
      },
    },
    '/api/partner-applications/{id}': {
      patch: {
        tags: ['Website Forms', 'GitHub PR #327 Bridge'],
        summary: 'Atualizar estado e notas de candidatura de parceiro',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  status: { type: 'string', enum: ['received', 'under_review', 'approved', 'rejected'] },
                  note: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Candidatura atualizada', content: { 'application/json': { schema: { type: 'object' } } } },
          404: { description: 'Candidatura não encontrada' },
        },
      },
    },
    '/api/purchase-orders/{id}': {
      get: {
        tags: ['Sourcing Requests (RFQ)', 'GitHub PR #327 Bridge'],
        summary: 'Acompanhar Ordem de Compra / PO privada (source-ao/track.js)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', example: 'PO-AO-2026-0001' } },
          { name: 'token', in: 'query', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: { description: 'Estado da PO e conformidade 3-Way Matching', content: { 'application/json': { schema: { type: 'object' } } } },
          403: { description: 'Token privado inválido' },
          404: { description: 'PO não encontrada' },
        },
      },
    },
    '/api/analytics/executive': {
      get: {
        tags: ['Sourcing Requests (RFQ)'],
        summary: 'KPIs executivos em Kz, funil RFQ -> Proposta -> PO e 3-Way Matching',
        responses: {
          200: { description: 'Métricas agregadas do funil comercial', content: { 'application/json': { schema: { type: 'object' } } } },
        },
      },
    },
    '/api/sourcing-requests/export': {
      get: {
        tags: ['Sourcing Requests (RFQ)'],
        summary: 'Exportar pedidos RFQ em CSV (UTF-8 BOM) com filtro opcional por estado',
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string' }, required: false },
        ],
        responses: {
          200: { description: 'Ficheiro CSV UTF-8 BOM', content: { 'text/csv': { schema: { type: 'string' } } } },
        },
      },
    },
    '/api/purchase-orders/export': {
      get: {
        tags: ['Sourcing Requests (RFQ)'],
        summary: 'Exportar Ordens de Compra e conferência 3-Way Matching em CSV',
        responses: {
          200: { description: 'Ficheiro CSV UTF-8 BOM', content: { 'text/csv': { schema: { type: 'string' } } } },
        },
      },
    },
    '/api/partner-applications/export': {
      get: {
        tags: ['Website Forms'],
        summary: 'Exportar candidaturas de parceiros em CSV',
        responses: {
          200: { description: 'Ficheiro CSV UTF-8 BOM', content: { 'text/csv': { schema: { type: 'string' } } } },
        },
      },
    },
    '/source-ao/smart-rfq.js': {
      get: {
        tags: ['GitHub PR #327 Bridge', 'Sourcing Requests (RFQ)'],
        summary: 'Script drop-in smart-rfq.js ligado a POST /api/sourcing-requests',
        responses: {
          200: { description: 'JavaScript bundle para PR #327', content: { 'application/javascript': { schema: { type: 'string' } } } },
        },
      },
    },
    '/api/suppliers': {
      get: {
        tags: ['Source AO Search & Sourcing'],
        summary: 'Fornecedores verificados na rede HMATIAS em Angola',
        responses: {
          200: {
            description: 'Lista de fornecedores verificados',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Authentication & API Keys'],
        summary: 'Register new user account',
        description: 'Creates a user account, starter character, and session token for Source AO.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'email', 'password'],
                properties: {
                  username: { type: 'string', example: 'matias_adventurer' },
                  email: { type: 'string', format: 'email', example: 'player@comercialhmatiasps.com' },
                  password: { type: 'string', format: 'password', example: 'secret2026' },
                  displayName: { type: 'string', example: 'Matias Warrior' },
                  role: { type: 'string', enum: ['player', 'developer', 'admin'], default: 'player' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'User registered successfully',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    token: { type: 'string', example: 'sao_token_usr_123_456' },
                    user: { $ref: '#/components/schemas/User' },
                  },
                },
              },
            },
          },
          409: { description: 'Username or email already in use' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Authenticate user',
        description: 'Validates credentials and returns session Bearer token.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['identifier', 'password'],
                properties: {
                  identifier: { type: 'string', example: 'matias_admin' },
                  password: { type: 'string', format: 'password', example: 'admin123' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Login successful',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    token: { type: 'string', example: 'sao_token_usr_matias_admin_01_1729000000' },
                    user: { $ref: '#/components/schemas/User' },
                  },
                },
              },
            },
          },
          401: { description: 'Invalid username/email or password' },
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Authentication'],
        summary: 'Get active session profile',
        security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
        responses: {
          200: {
            description: 'Profile information',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    authenticated: { type: 'boolean' },
                    authType: { type: 'string' },
                    user: { $ref: '#/components/schemas/User' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/auth/keys': {
      get: {
        tags: ['Authentication'],
        summary: 'List active API keys',
        security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
        responses: {
          200: {
            description: 'Array of API Keys',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    keys: { type: 'array', items: { $ref: '#/components/schemas/ApiKey' } },
                  },
                },
              },
            },
          },
        },
      },
      post: {
        tags: ['Authentication'],
        summary: 'Generate new API key',
        security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name'],
                properties: {
                  name: { type: 'string', example: 'Comercial H Matias PS Client' },
                  scopes: {
                    type: 'array',
                    items: { type: 'string' },
                    example: ['auth:users', 'sync:read', 'sync:write', 'realtime:stream'],
                  },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Created API Key',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    apiKey: { $ref: '#/components/schemas/ApiKey' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/sync/push': {
      post: {
        tags: ['Data Synchronization'],
        summary: 'Push delta updates',
        description: 'Uploads local state changes with revision incrementing and conflict resolution.',
        security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/SyncPushPayload' },
            },
          },
        },
        responses: {
          200: {
            description: 'Delta successfully applied',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    collection: { type: 'string' },
                    syncedCount: { type: 'integer' },
                    conflictsResolvedCount: { type: 'integer' },
                    newRevision: { type: 'integer' },
                    serverTimestamp: { type: 'string', format: 'date-time' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/sync/pull': {
      get: {
        tags: ['Data Synchronization'],
        summary: 'Pull delta updates since revision',
        security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
        parameters: [
          { name: 'collection', in: 'query', schema: { type: 'string', example: 'characters' } },
          { name: 'sinceRevision', in: 'query', schema: { type: 'integer', default: 0, example: 100 } },
        ],
        responses: {
          200: {
            description: 'Array of changed items since requested revision',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/SyncPullResponse' },
              },
            },
          },
        },
      },
    },
    '/api/sync/status': {
      get: {
        tags: ['Data Synchronization'],
        summary: 'Get sync health, revision counter, and collections',
        responses: {
          200: {
            description: 'Sync status metrics',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'HEALTHY' },
                    currentRevision: { type: 'integer', example: 104 },
                    totalSyncRecords: { type: 'integer' },
                    collections: { type: 'object' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/sync/history': {
      get: {
        tags: ['Data Synchronization'],
        summary: 'Export recent synchronization history (JSON or CSV)',
        description: 'Retrieves chronological transaction logs for delta pushes and conflict resolutions. Use ?format=csv to export CSV for external reporting and business intelligence.',
        parameters: [
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 100 }, description: 'Max events to return' },
          { name: 'collection', in: 'query', schema: { type: 'string' }, description: 'Filter by collection' },
          { name: 'format', in: 'query', schema: { type: 'string', enum: ['json', 'csv'], default: 'json' }, description: 'Output format' },
        ],
        responses: {
          200: {
            description: 'Transaction history log (JSON or CSV file attachment)',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean', example: true },
                    count: { type: 'integer', example: 5 },
                    latestRevision: { type: 'integer', example: 104 },
                    history: { type: 'array', items: { type: 'object' } },
                  },
                },
              },
              'text/csv': {
                schema: { type: 'string' },
              },
            },
          },
        },
      },
    },
    '/api/sync/history/export': {
      get: {
        tags: ['Data Synchronization'],
        summary: 'Download recent synchronization history as RFC 4180 CSV file',
        description: 'Dedicated endpoint returning a UTF-8 BOM CSV attachment of recent sync transactions for external reporting and analytics pipelines.',
        parameters: [
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 200 } },
          { name: 'collection', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          200: {
            description: 'CSV file attachment',
            content: {
              'text/csv': {
                schema: { type: 'string' },
              },
            },
          },
        },
      },
    },
    '/api/realtime/stream': {
      get: {
        tags: ['Real-Time Updates'],
        summary: 'Subscribe to Server-Sent Events (SSE) Stream',
        description: 'Persistent HTTP connection streaming live world events, data sync broadcasts, and player presence.',
        parameters: [
          { name: 'token', in: 'query', schema: { type: 'string' }, description: 'Session Bearer token' },
          { name: 'apiKey', in: 'query', schema: { type: 'string' }, description: 'Commercial API key' },
          { name: 'channel', in: 'query', schema: { type: 'string', default: 'global' } },
        ],
        responses: {
          200: {
            description: 'SSE stream initiated (text/event-stream)',
            content: {
              'text/event-stream': {
                schema: {
                  type: 'string',
                  example: 'event: message\ndata: {"event":"world_event","data":{"message":"Invasión iniciada"}}\n\n',
                },
              },
            },
          },
        },
      },
    },
    '/api/realtime/broadcast': {
      post: {
        tags: ['Real-Time Updates'],
        summary: 'Dispatch real-time broadcast to connected browsers',
        security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/RealtimeBroadcastPayload' },
            },
          },
        },
        responses: {
          200: {
            description: 'Broadcast packet queued and delivered',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    deliveredToClients: { type: 'integer', example: 5 },
                    event: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/game/characters': {
      get: {
        tags: ['Game & Characters'],
        summary: 'Get characters list',
        responses: {
          200: {
            description: 'Array of characters',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    characters: { type: 'array', items: { $ref: '#/components/schemas/Character' } },
                  },
                },
              },
            },
          },
        },
      },
      post: {
        tags: ['Game & Characters'],
        summary: 'Save or update character stats',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Character' },
            },
          },
        },
        responses: {
          200: {
            description: 'Character saved',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    character: { $ref: '#/components/schemas/Character' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/db/query': {
      get: {
        tags: ['Database Management'],
        summary: 'Query records from a collection',
        security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
        parameters: [
          { name: 'collection', in: 'query', schema: { type: 'string', example: 'characters' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          200: {
            description: 'Filtered records',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    collection: { type: 'string' },
                    totalCount: { type: 'integer' },
                    records: { type: 'array', items: { type: 'object' } },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/db/export': {
      get: {
        tags: ['Database Management'],
        summary: 'Export complete database as JSON backup',
        responses: {
          200: {
            description: 'Complete JSON dump',
            content: {
              'application/json': { schema: { type: 'object' } },
            },
          },
        },
      },
    },
    '/api/info': {
      get: {
        tags: ['System & Health'],
        summary: 'Get gateway configuration, active stats, and endpoint manifest',
        responses: {
          200: {
            description: 'API platform info',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
    '/ready': {
      get: {
        tags: ['System & Health', 'GitHub PR #327 Bridge'],
        summary: 'Readiness probe expected by PR #327 website-lead-intake.js',
        responses: {
          200: {
            description: 'Gateway ready status',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean', example: true },
                    ready: { type: 'boolean', example: true },
                    environment: { type: 'string', example: 'production' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/health': {
      get: {
        tags: ['System & Health'],
        summary: 'Check API gateway status, telemetry, and 15-minute traffic trends',
        responses: {
          200: {
            description: 'Gateway health info and 15m trend indicators',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean', example: true },
                    status: { type: 'string', example: 'ONLINE' },
                    service: { type: 'string', example: 'source-ao-api' },
                    version: { type: 'string', example: '2.9.0' },
                    uptimeSeconds: { type: 'integer' },
                    activeSSEConnections: { type: 'integer' },
                    totalApiRequests: { type: 'integer' },
                    totalSyncEvents: { type: 'integer' },
                    trends15m: { type: 'object' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/telemetry/throughput': {
      get: {
        tags: ['System & Health'],
        summary: 'Get 60-minute API request throughput series and 15-minute trends',
        responses: {
          200: {
            description: 'Minute-by-minute request throughput metrics over the last 60 minutes',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean', example: true },
                    windowMinutes: { type: 'integer', example: 60 },
                    lastUpdated: { type: 'string', format: 'date-time' },
                    buckets: { type: 'array', items: { type: 'object' } },
                    summary: { type: 'object' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/telemetry/simulate-spike': {
      post: {
        tags: ['System & Health'],
        summary: 'Simulate a traffic burst for testing throughput monitoring',
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  magnitude: { type: 'integer', default: 65, example: 65 },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Spike injected and telemetry SSE broadcast emitted',
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
  },
};
