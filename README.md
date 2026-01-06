# System Monitor Web App

A real-time web application that displays live CPU and memory usage along with the top 10 running processes on the server.

## Features

- Real-time CPU usage monitoring
- Real-time memory usage monitoring
- Top 10 running processes list with CPU and memory percentages
- Web-based interface accessible from any browser

## Prerequisites

- Node.js (version 18 or higher)
- Ubuntu 24.04 or compatible Linux system

## Installation

1. Clone or download the project files.
2. Navigate to the project directory.
3. Install dependencies:

   ```bash
   npm install
   ```

## Running the Application

Start the server:

```bash
npm start
```

The application will be available at `http://localhost:3000`.

## Usage

Open your web browser and navigate to `http://localhost:3000`. The page will automatically update with live system statistics every second.

## Technologies Used

- Node.js
- Express.js
- Socket.io
- Systeminformation library
- HTML/CSS/JavaScript

## Deployment

This application is designed to run on Ubuntu 24.04 server. Ensure Node.js and npm are installed on the server.

For production deployment, consider using a process manager like PM2 to keep the application running.