import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/fredoka/500.css'
import '@fontsource/fredoka/600.css'
import '@fontsource/atkinson-hyperlegible/400.css'
import '@fontsource/atkinson-hyperlegible/700.css'
import './styles.css'
import App from './App'
import { Oops } from './components/Oops'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Oops>
      <App />
    </Oops>
  </StrictMode>,
)
