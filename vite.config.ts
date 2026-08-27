import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: "./", // 정적 배포 어디서든 (하위 경로 포함) 동작
  plugins: [react()],
})
