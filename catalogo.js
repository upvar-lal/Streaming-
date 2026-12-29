// CATÁLOGO DO SITE — o que está aqui aparece para TODO MUNDO que abrir o site.
// Para colocar outra série ou filme de vez, copie o exemplo abaixo para dentro da lista,
// depois do último "}" e antes do "]" (separando com vírgula), e ponha os vídeos na pasta videos/.
//
//  {
//    "id": "meu-filme",                  (um nome único, sem espaço)
//    "tipo": "filme",                    ("filme" ou "serie")
//    "titulo": "Meu Filme",
//    "descricao": "Sobre o que é.",
//    "capa": "img/minha-capa.jpg",       (opcional)
//    "episodios": [
//      { "titulo": "Meu Filme", "arquivo": "videos/meu-filme.mp4" }
//    ]
//  }
window.CATALOGO = [
  {
    "id": "amigos-de-josef",
    "tipo": "serie",
    "titulo": "Amigos de Josef",
    "ano": 2026,
    "criador": "Vitor",
    "frase": "Ele só queria dormir.",
    "descricao": "Josef tem oito anos e não dorme desde que nasceu. Com os amigos, ele transforma um bairro abandonado num mundo só deles. Baseada nos quadrinhos que o Vitor desenhava quando criança.",
    "capa": "img/capa.jpg",
    "banner": "img/banner.jpg",
    "logo": "img/logo.png",
    "episodios": [
      {
        "titulo": "O bairro atrás do muro",
        "arquivo": "videos/ep1.mp4",
        "miniatura": "img/ep1.jpg",
        "duracao": 164,
        "resumo": "Josef não dorme desde que nasceu. Ele acha um bairro abandonado atrás do muro e cria as regras do lugar."
      },
      {
        "titulo": "O cara da flecha",
        "arquivo": "videos/ep2.mp4",
        "miniatura": "img/ep2.jpg",
        "duracao": 183,
        "resumo": "Um mascarado que nunca fala aparece no bairro. A turma monta um plano ruim, mas bom."
      },
      {
        "titulo": "O alçapão",
        "arquivo": "videos/ep3.mp4",
        "miniatura": "img/ep3.jpg",
        "duracao": 236,
        "resumo": "Uma casa está aberta, e no chão tem um alçapão. Josef não devia ter entrado."
      },
      {
        "titulo": "O Futuro Prometido",
        "arquivo": "videos/ep4.mp4",
        "miniatura": "img/ep4.jpg",
        "duracao": 205,
        "resumo": "Uma porta nova no porão leva a turma a um lugar perfeito, com peixes no céu. Perfeito demais."
      },
      {
        "titulo": "Simulação Medieval",
        "arquivo": "videos/ep5.mp4",
        "miniatura": "img/ep5.jpg",
        "duracao": 425,
        "resumo": "Josef começa como agricultor e, com muita gambiarra, decide que vai ser rei."
      },
      {
        "titulo": "A Coleção Proibida",
        "arquivo": "videos/ep6.mp4",
        "miniatura": "img/ep6.jpg",
        "duracao": 312,
        "resumo": "O pai de Josef esconde uma sala secreta de jogos. O silêncio tem preço."
      },
      {
        "titulo": "Aula nas Férias",
        "arquivo": "videos/ep7.mp4",
        "miniatura": "img/ep7.jpg",
        "duracao": 253,
        "resumo": "Só quatro alunos aparecem na escola. A aula vira mercadinho, música, filme e futebol."
      },
      {
        "titulo": "O Trono do Bairro",
        "arquivo": "videos/ep8.mp4",
        "miniatura": "img/ep8.jpg",
        "duracao": 1182,
        "resumo": "Especial de 20 minutos: um RPG no bairro inteiro, bases escondidas, um rival chamado Diogo e uma banqueira de olho no dinheiro."
      }
    ]
  }
];
