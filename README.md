# Team Presence Tracker

## Pre-Setup

- Create google app password for Email that sends the daily email
- Create new Google Client ID in Google Cloud for google authentication
- Create database with correct schemas
- Create JWT Secret for token generation
- Build frontend and backend

```
cd frontend
npm ci
npm run build
```

```
cd backend
npm ci
npm run build
```

## Start Servers

- Run Database
  - Win + R
  - services.mcs
  - Check for MYSQL

- Start Frontend

```
cd frontend
npm run dev -- --host 0.0.0.0
```

- Start Backend
- 
```
cd backend
npm start
```

## Implemented Features
- Create Account
  - Create accounts using full name, email, and password
- Login
  - Login manually using credentials
  - Login using google
- Calendar
  - Displays approved time off requests from users for selected day
- Approve (Admin)
  - Approve Requests Tab
    - Approve or deny time off requests
    - Edits approved and pending time off requests
  - Past Requests
    - Displays time off requests from previous months
    - Select and delete time off requests
- Accounts (Admin)
  - Displays employee accounts and amount of hours they have
  - Changes the hours for that employee's account
- Time Off Request
  - Submit a time off request including start/end date, leave/return time, reason, and total hours
  - Displays hours balance for your account
  - Displays the history and status of time off requests submited for that user

## Possible Errors and Fix

- Google Authentication (Access Blocked: Authorization Error)
  - Create District Domain
  - Go to API & Services -> Clients -> Client IDs
  - Add Login URL to Authroized JavaScript Origins
- API Errors
  - Ensure env variables have correct IPv4 address and ports