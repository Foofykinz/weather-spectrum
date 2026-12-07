import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { installOps, ops } from './ops/diagnostics'
import { observeRequests } from './utils/fetchTimeout'

// The operations center: errors and how each data source answers, kept in this browser only.
installOps()
observeRequests(ops.recordRequest)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)