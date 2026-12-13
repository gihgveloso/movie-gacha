<div align="center">

# 🎟️ Movie Gacha

**A roleta 3D retrô-kawaii para decidir o que assistir sem atrito.**  
Unifique sua watchlist do Letterboxd, notas e prints de streaming em uma máquina de caça-níqueis interativa e física.

[![Live Demo](https://img.shields.io/badge/Demo_ao_Vivo-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://gihgveloso-movie-gacha.vercel.app/)
[![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=three.js&logoColor=white)](https://threejs.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Vercel Serverless](https://img.shields.io/badge/Vercel-Serverless_API-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)
[![Google Gemini](https://img.shields.io/badge/Gemini_AI-Vision_OCR-4285F4?style=for-the-badge&logo=google&logoColor=white)](https://ai.google.dev/)
[![TMDB API](https://img.shields.io/badge/TMDB_API-Metadata_%26_Posters-01B4E4?style=for-the-badge&logo=themoviedatabase&logoColor=white)](https://www.themoviedb.org/)

<br />

<p align="center">
  <a href="https://gihgveloso-movie-gacha.vercel.app/"><strong>Explorar Demo ao Vivo »</strong></a>
</p>

</div>

---

## 📸 Demonstração Visual

### 🎰 A Máquina Retrô & O Ingresso de Cinema
![Hero Banner](./docs/preview-hero.png)

### 📋 Setup Inicial (Onboarding) & Ingresso da Sessão
![Ticket & Onboarding](./docs/preview-features.png)

### 🧭 Roteiro da Noite, Caça-Níqueis 3D & Pote de Assistidos
![Roteiro, Máquina & Pote de Assistidos](./docs/preview-flows.png)

---

## ✨ Funcionalidades Principais

* **🎰 Máquina Caça-Níqueis 3D Interativa**:
  * Modelagem tridimensional procedural em Three.js com iluminação de estúdio vintage, cilindros giratórios dinâmicos, alavanca mecânica física com rebote de mola e botões táteis no deck.
  * Suporte a rotação livre com câmera orbital e física realista de cápsula caindo na gaveta.

* **🎯 4 Perguntas Rápidas ou Puxada Surpresa**:
  * Escolha a atmosfera da sessão (Filme Único ou Sessão Dupla, duração desejada, companhia e vibe emocional: *Conforto*, *Tensão*, *Nó na Cabeça*, *Para Chorar* ou *Adrenalina*).
  * Ou puxe a alavanca direto para uma recomendação instantânea sem decisões exaustivas.

* **🌐 Sincronização Direta do Letterboxd (`@username`)**:
  * Conexão serverless com suporte a paginação assíncrona da sua watchlist pública no Letterboxd, sem necessidade de exportar arquivos CSV.
  * Fallbacks resilientes com proxy CORS automático e tratamento claro de perfis privados.

* **📷 Leitor de Prints de Streaming com IA (Gemini Vision)**:
  * Arraste ou suba capturas de tela do seu feed do TikTok, notas do celular, Netflix ou Prime Video. A IA identifica e extrai automaticamente todos os títulos visíveis para a máquina.

* **🇧🇷 Verificação de Disponibilidade de Streaming no Brasil**:
  * Consulta em tempo real via TMDB regionalizado (`watch_region=BR`) indicando em quais catálogos nacionais (Netflix, Prime Video, Max, Disney+, Apple TV+, MUBI, Globoplay) o filme sorteado está disponível para reprodução ou aluguel.

* **🎟️ Ingressos Colecionáveis & O Pote de Assistidos**:
  * Ingressos estilizados estilo *Cinema Club Admit One* com pôster oficial em alta resolução, avaliação verificada do IMDb com link direto, trailer oficial no YouTube e botões rápidos.
  * Guarde os filmes assistidos com avaliação de 1 a 5 estrelas e retorno programado para re-sorteios futuros.

---

## 🛠️ Stack Tecnológica

| Camada | Tecnologia |
| :--- | :--- |
| **Frontend SPA** | React 19, TypeScript, Vite, Motion |
| **Gráficos 3D** | Three.js (WebGL com canvas procedural unlit e sombras pré-renderizadas) |
| **Estilização** | Tailwind CSS v4, Tipografias retrô (*Fraunces*, *Plus Jakarta Sans*, *Space Mono*) |
| **Backend & Serverless** | Vercel Serverless Functions (`/api/letterboxd`, `/api/tmdb`, `/api/extract-movie`), Express local |
| **APIs Externas** | Google Gemini 2.5 Flash / Hydrogen, TMDB API (v3), OMDb API |

---

## 🚀 Como Rodar Localmente

### Pré-requisitos
* [Node.js](https://nodejs.org/) (versão 18 ou superior)
* [npm](https://www.npmjs.com/) ou [pnpm](https://pnpm.io/)

### Passo a Passo

1. **Clone o repositório:**
   ```bash
   git clone https://github.com/seu-usuario/movie-gacha.git
   cd movie-gacha
   ```

2. **Instale as dependências:**
   ```bash
   npm install
   ```

3. **Configure as variáveis de ambiente:**
   Copie o modelo de variáveis de ambiente:
   ```bash
   cp .env.example .env
   ```
   Abra o arquivo `.env` e configure suas chaves de API:
   ```ini
   # Google Gemini API (para leitura de prints com IA)
   GEMINI_API_KEY=sua_chave_gemini_aqui

   # The Movie Database (para pôsteres, busca e streamings no Brasil)
   TMDB_API_KEY=sua_chave_tmdb_aqui

   # OMDb API (para notas oficiais do IMDb)
   OMDB_API_KEY=sua_chave_omdb_aqui
   ```

4. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```
   Acesse a aplicação no navegador em `http://localhost:3000`.

5. **Gerar build de produção:**
   ```bash
   npm run build
   ```

---

## ☁️ Deploy no Vercel

1. Suba o projeto para o seu GitHub.
2. No painel do [Vercel](https://vercel.com/), clique em **Add New Project** e selecione o repositório `movie-gacha`.
3. Em **Settings > Environment Variables**, adicione as seguintes variáveis:
   * `TMDB_API_KEY`
   * `OMDB_API_KEY`
   * `GEMINI_API_KEY`
4. Clique em **Deploy**. As rotas da SPA e as serverless functions em `/api/*` já estão configuradas através do `vercel.json`.

---

## 🔒 Segurança

* O repositório segue diretrizes rigorosas contra vazamento de credenciais: o `.gitignore` impede a inclusão de arquivos `.env`, `.env.local` e logs.
* Chamadas para APIs que utilizam chaves privadas são intermediadas por rotas serverless (`/api/*`), impedindo a exposição de segredos no código cliente.

---

## 📄 Licença

Este projeto é disponibilizado sob a licença [MIT](./LICENSE).
Desenvolvido com carinho para acabar com o dilema de *"o que vamos assistir hoje?"*.
