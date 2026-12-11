# 🌍 Tripora – Your Journey, Your Way

<p align="center">
  <strong>Explore destinations. Plan your trips. Book your next adventure.</strong>
</p>

<p align="center">
  🚀 AI-Assisted Travel Platform | ✈️ Smart Trip Planning | 🏨 Travel Booking
</p>

---

## 🌟 About Tripora

**Tripora** is a modern travel and tourism website designed to make exploring destinations and planning trips easier.

Users can discover travel destinations, explore available packages, view day-wise itineraries, customize trips, manage bookings, and complete a simulated payment process.

Tripora provides separate experiences for customers and website owners through dedicated login portals.

🌐 **Live Website:** https://tripora-phi-peach.vercel.app

💻 **GitHub Repository:** https://github.com/rupakanakala16-design/Tripora

---

## ✨ Key Features

### 🧳 Customer Features

- 🔐 Google Authentication
- 🌍 Explore popular travel destinations
- 📦 Browse available travel packages
- 🗓️ View day-wise travel itineraries
- 🖼️ Explore destination-related images
- 🏨 View hotel and accommodation details
- 💰 View package prices and price breakdowns
- 🛒 Add and manage trips through the Cart
- ✈️ Create custom trip requests
- 📝 Enter traveller details
- 📋 Review booking information
- 💳 Experience a simulated payment gateway
- 📱 View booking confirmation and receipts
- 👤 Manage customer profile and bookings

### 👑 Owner Features

- 🔐 Dedicated Owner Login
- 📊 Owner Dashboard
- 📦 Manage travel packages
- ➕ Add new travel packages
- ✏️ Edit package information
- 🗑️ Manage existing packages
- 📋 View customer bookings
- 👥 Manage travel-related information
- 🗄️ Access database-backed owner features

### 🎨 User Interface

- 🌌 Modern glassmorphism design
- 🌈 Beautiful gradients and visual effects
- 🎬 Animated 3D-style homepage experience
- 🏞️ Destination-based visuals
- 📱 Responsive desktop and mobile layouts
- ✨ Smooth transitions and animations
- 🧭 Simple navigation and customer-friendly language

---

## 🛠️ Technologies Used

| Technology | Purpose |
|---|---|
| Next.js | Frontend framework and application routing |
| React.js | Component-based user interface |
| TypeScript | Type-safe application development |
| Tailwind CSS | Styling and responsive layouts |
| JavaScript | Application functionality |
| Supabase | Database and authentication |
| PostgreSQL | Relational database |
| Google OAuth | Google-based login |
| QR Code | Demo payment QR generation |
| Node.js | JavaScript runtime |
| npm | Package management |
| Git | Version control |
| GitHub | Source code hosting |
| Vercel | Website deployment |

### 🎨 Development Tools

- 💻 Visual Studio Code – Code editor
- 🤖 Claude Code – AI-assisted coding and debugging
- 🚀 Antigravity – AI-assisted development workflow
- 🐙 GitHub – Repository and version management
- ▲ Vercel – Deployment and hosting
- 🗄️ Supabase Dashboard – Database and authentication management
- 🌐 Chrome DevTools – Browser testing and debugging

---

## 🏗️ Project Architecture

Tripora uses a modern full-stack architecture.

```text
                  🌍 TRIPORA
                      |
          --------------------------
          |                        |
      CUSTOMER PORTAL          OWNER PORTAL
          |                        |
      Google Login              Owner Login
          |                        |
      Destinations             Owner Dashboard
          |                        |
      Packages                 Package Management
          |                        |
      Trip Planning            Booking Management
          |                        |
      Booking Details          Supabase Database
          |
      Demo Payment
          |
      Booking Confirmation
          |
        Receipt
```

### 🔐 Authentication

Tripora provides two separate login experiences:

- Customer Portal: `/login`
- Owner Portal: `/owner/login`

Google authentication is supported through Supabase Auth.

Customer and owner sessions are handled separately, with owner access controlled by database role verification.

### 🗄️ Database

Tripora uses Supabase with PostgreSQL for storing and managing application data.

Database-related functionality includes:

- User profiles
- Customer and owner roles
- Travel packages
- Booking information
- Custom trip requests
- Payment simulation records

Database schema and migrations are maintained in the `supabase` directory.

---

## 💳 Payment System

Tripora currently uses a **Demo Payment Gateway** for testing and demonstration.

Available payment options:

- 📱 Wallet
- 🏦 Netbanking
- 💳 Cards
- 📷 Scan QR

The wallet option provides simulated wallet choices, and the QR option opens a demo QR simulator.

**Important:** Payments are simulated. The website does not currently process real financial transactions or transfer real money.

---

## 📁 Project Structure

```text
tripora/
│
├── app/
│   ├── api/                  # Backend API routes
│   ├── bookings/             # Booking and checkout pages
│   ├── components/           # Reusable UI components
│   ├── custom-trips/         # Custom trip functionality
│   ├── login/                # Customer login
│   ├── owner/                # Owner portal
│   ├── packages/             # Travel packages
│   ├── profile/              # Customer profile
│   └── trips/                # Customer trips
│
├── lib/
│   ├── booking-store.ts      # Booking data operations
│   ├── booking-themes.ts     # Booking visual themes
│   ├── destinations.ts       # Destination information
│   ├── packages-data.ts      # Package information
│   └── data-service.ts       # Data services
│
├── public/
│   ├── destinations/         # Destination images
│   ├── frames/               # Homepage animation frames
│   └── taj-frames/           # Taj Mahal animation frames
│
├── scripts/                  # Development and test scripts
│
├── supabase/                 # Database schema and migrations
│
├── .env.example              # Environment variable template
├── .gitignore                # Git ignored files
├── package.json              # Dependencies and scripts
├── tsconfig.json             # TypeScript configuration
└── README.md                 # Project documentation
```

---

## ⚙️ Installation and Setup

Follow these steps to run Tripora locally.

### 1️⃣ Clone the Repository

```bash
git clone https://github.com/rupakanakala16-design/Tripora.git
```

### 2️⃣ Navigate to the Project

```bash
cd Tripora/tripora
```

### 3️⃣ Install Dependencies

```bash
npm install
```

### 4️⃣ Configure Environment Variables

Create a `.env.local` file in the project root.

Use `.env.example` as the reference and configure the required Supabase URL, public key, server-side credentials, authentication settings, and other required application variables.

⚠️ Never upload `.env.local`, database passwords, service-role keys, or other secrets to GitHub.

### 5️⃣ Start the Development Server

```bash
npm run dev
```

### 6️⃣ Open the Website

Visit:

```text
http://localhost:3000
```

---

## 🧪 Testing and Quality Checks

The following development checks are used to verify the application.

### TypeScript Check

```bash
npx tsc --noEmit
```

### ESLint Check

```bash
npm run lint
```

### Production Build

```bash
npm run build
```

### Start Production Build Locally

```bash
npm run start
```

### Itinerary Image Regression Tests

```bash
node scripts/repair-itinerary-images.test.mjs
```

These tests verify image repair behavior, including preservation of owner-edited images and prevention of duplicate image assignments.

---

## 🚀 Deployment

Tripora is deployed using **Vercel** and connected to GitHub.

### Deployment Workflow

```text
Local Development
       |
       v
    Git Commit
       |
       v
   GitHub Main
       |
       v
 Vercel Deployment
       |
       v
  Live Website 🌍
```

### Push Changes to GitHub

```bash
git add .
git commit -m "Update Tripora website"
git push origin main
```

Vercel automatically starts a deployment when the connected GitHub branch receives new changes.

🌐 **Production Website:** https://tripora-phi-peach.vercel.app

---

## 🔒 Security and Privacy

- 🔐 Authentication through Supabase
- 👤 Separate customer and owner sessions
- 🛡️ Role-based owner API authorization
- 🔑 Environment variables for sensitive configuration
- 🚫 Secret files excluded through `.gitignore`
- 🔒 HTTPS through the deployment platform

---

## 🎯 Project Goals

Tripora aims to make travel planning more convenient by combining:

- 🌍 Destination discovery
- 🧳 Travel package browsing
- 🗓️ Day-wise itinerary planning
- 📝 Custom trip requests
- 💰 Transparent booking information
- 💳 Simulated payment experience
- 👑 Owner-side package and booking management

---

## 🔮 Future Improvements

Potential future enhancements include:

- 💳 Secure real payment gateway integration
- 🗺️ Interactive maps and route planning
- 🌦️ Live weather information
- ⭐ Verified customer reviews and ratings
- 📧 Booking email notifications
- 🏨 Live hotel availability
- 📊 Advanced owner analytics
- 🌍 More destinations and travel packages
- 📱 Further mobile performance improvements

---

## 👩‍💻 Developer

**Rupa Kankala**

🎓 B.Tech – Computer Science and Engineering  
🏫 NxtWave Institute of Advanced Technology (NIAT), Visakhapatnam

### Technical Skills

- HTML
- CSS
- JavaScript
- Python
- C Programming
- React.js
- Next.js
- TypeScript
- Supabase
- Git and GitHub

🔗 **GitHub:** https://github.com/rupakanakala16-design

---

## ❤️ Acknowledgements

Thanks to the open-source technologies and development tools that helped make Tripora possible.

Built with creativity, learning, and a passion for travel. ✈️

<p align="center">
  <strong>🌍 TRIPORA – Your Journey, Your Way! ❤️</strong>
</p>
