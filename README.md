CareerLoop – Professional Networking & Career Platform

CareerLoop is a full-stack professional networking and career development platform designed to connect users, recruiters, and job seekers in one place.

Users can create professional profiles, share posts, connect with other professionals, communicate through real-time messaging, explore job opportunities, and apply for jobs. Recruiters can publish job openings and manage applications.

🔗 Live Demo
https://carrier-loop-tau.vercel.app/
📂 GitHub Repository
https://github.com/codebydhiraj144/Carrier-Loop/

## Screenshots

### 1. Public Landing Page!
<img width="1895" height="897" alt="Screenshot 2026-12-29 205031" src="https://github.com/user-attachments/assets/76cf37d6-0769-4f77-a86b-cad599d6abe7" />


### 2. Login & Signup
<img width="1917" height="908" alt="Screenshot 2026-12-29 205146" src="https://github.com/user-attachments/assets/e6943947-945f-41ab-9c40-9eb177735be0" />

### 3. Home Feed
<img width="1892" height="917" alt="Screenshot 2026-12-29 205225" src="https://github.com/user-attachments/assets/fdf683fa-26e4-4157-b376-ad27941f73d1" />

### 4. User profile
<img width="1896" height="902" alt="Screenshot 2026-12-29 205651" src="https://github.com/user-attachments/assets/0743be86-36a9-4dd8-9a55-1c1beb928b3a" />

### 5. Recruiter Dashboard
<img width="1901" height="911" alt="Screenshot 2026-12-29 210123" src="https://github.com/user-attachments/assets/4bffc3c1-5e0d-4ce0-8601-fa9a6444cddf" />

### 6. Recruiter Profile
<img width="1917" height="916" alt="Screenshot 2026-12-29 213039" src="https://github.com/user-attachments/assets/b54e3c6a-47f5-4c20-96ca-8656268496b7" />

### 7. jobs page
<img width="1852" height="907" alt="Screenshot 2026-12-29 213528" src="https://github.com/user-attachments/assets/7ea9c872-7550-43e1-b2bc-2daa087decfb" />

### 8. messaging
<img width="1912" height="915" alt="Screenshot 2026-12-29 213707" src="https://github.com/user-attachments/assets/07263c83-f39f-4f7b-9980-4d1679a0ee4f" />

### 9. Notification
<img width="1902" height="892" alt="Screenshot 2026-12-29 213922" src="https://github.com/user-attachments/assets/8cb508a2-5530-4dad-82ce-dbd94195f921" />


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
