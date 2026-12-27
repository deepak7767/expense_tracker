import { installMotion } from './shared/motion.js'
import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App.jsx'
import './shared/styles.css'
createRoot(document.getElementById('root')).render(<App />)

installMotion()
