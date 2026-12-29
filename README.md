CareerLoop – Professional Networking & Career Platform

CareerLoop is a full-stack professional networking and career development platform designed to connect users, recruiters, and job seekers in one place.

Users can create professional profiles, share posts, connect with other professionals, communicate through real-time messaging, explore job opportunities, and apply for jobs. Recruiters can publish job openings and manage applications.

Features

Authentication & Account Management

- User registration and login.
- JWT-based authentication.
- Password hashing using bcrypt.
- Google authentication.
- Email verification.
- Forgot password and password reset functionality.
- Protected routes and role-based access.

Professional Profiles

- Create and update professional profiles.
- Add career information and skills.
- View other users' profiles.
- Generate a profile PDF.

Social Networking

- Create and share posts.
- Like and comment on posts.
- Discover other professionals.
- Send and manage connection requests.
- View notifications.

Job Portal

- Recruiters can create and manage job postings.
- Users can explore available jobs.
- Apply for jobs with a resume and cover note.
- Recruiters can view and manage applications.
- Application statuses include Applied, Shortlisted, and Rejected.

Resume Features

- Upload resumes in supported formats.
- Generate a professional profile PDF.
- Analyze uploaded resumes using resume parsing and optional Gemini API integration.

Real-Time Communication

- Real-time messaging using Socket.IO.
- Online presence and message events.
- Connection-based messaging access.

File Uploads

- Image uploads using Multer and Cloudinary.
- Resume uploads using Multer and backend disk storage.

Tech Stack

Frontend

- Next.js 14 (Pages Router)
- React 18
- Redux Toolkit
- React-Redux
- Axios
- Tailwind CSS

Backend

- Node.js
- Express.js
- MongoDB
- Mongoose
- JWT
- bcrypt
- Multer
- Cloudinary
- Socket.IO

Additional Integrations

- Google OAuth
- Brevo email API
- Gemini API for optional resume analysis
- PDFKit and resume parsing libraries

Project Structure

CareerLoop/
│
├── frontend/
│   ├── public/
│   └── src/
│       ├── Components/
│       ├── config/
│       │   └── redux/
│       ├── layout/
│       └── pages/
│
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── socket/
│   ├── utils/
│   └── index.js
│
└── README.md

Installation and Setup

1. Clone the Repository

git clone https://github.com/codebydhiraj144/Carrier-Loop

2. Setup the Backend

cd backend
npm install

Create a ".env" file inside the "backend" folder:

PORT=9090
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=7d

CLIENT_ORIGINS=http://localhost:3000
CLIENT_URL=http://localhost:3000
FRONTEND_URL=http://localhost:3000

GOOGLE_CLIENT_ID=your_google_client_id

BREVO_API_KEY=your_brevo_api_key
MAIL_FROM=your_verified_sender_email

GEMINI_API_KEY=your_gemini_api_key

Add any other integration settings required by your configuration, and never commit real API keys or secrets to GitHub.

Start the backend:

npm run dev

The backend runs on:

http://localhost:9090

3. Setup the Frontend

Open another terminal:

cd frontend
npm install

Create a ".env.local" file inside the "frontend" folder:

NEXT_PUBLIC_API_URL=http://localhost:9090

Start the frontend:

npm run dev

Open the application:

http://localhost:3000

Application Architecture

CareerLoop follows a frontend-backend architecture.

1. The frontend is built using Next.js and React.
2. Redux Toolkit manages shared application state.
3. Axios sends HTTP requests to the backend.
4. Express handles API routes and controllers.
5. Mongoose communicates with MongoDB.
6. JWT authentication protects private operations.
7. Socket.IO supports real-time messaging and notification events.
8. Cloudinary handles image storage.

Security

- Passwords are hashed before being stored.
- JWT authentication is used for protected operations.
- Role-based authorization separates recruiter and user permissions.
- Email verification is supported.
- Helmet adds HTTP security headers.
- CORS controls allowed frontend origins.
- Rate limiting helps protect API endpoints.
- Resume access is handled through authorized backend routes.

Deployment

The frontend and backend can be deployed separately.

- Frontend: Vercel
- Backend: Render
- Database: MongoDB Atlas
- Image storage: Cloudinary

Configure the production environment variables and allowed frontend origins before deployment.

Future Improvements

- Add automated unit and integration tests.
- Improve application performance and pagination.
- Add advanced job search and filtering.
- Improve recruiter analytics.
- Add more real-time collaboration features.
- Improve resume analysis and recommendations.

Author

Developed as a full-stack web development project using the MERN ecosystem with Next.js, Redux Toolkit, and Socket.IO.

CareerLoop – Connect, Grow, and Build Your Career.
