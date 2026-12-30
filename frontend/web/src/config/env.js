export const ENV = {
  DATA_MODE: import.meta.env.VITE_DATA_MODE || 'api', // 'mock' | 'api'
  API_BASE_URL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1',
  WS_URL: import.meta.env.VITE_WS_URL || 'ws://localhost:8000/ws/dashboard',
  DEFAULT_DEVICE_CODE: import.meta.env.VITE_DEVICE_CODE || 'esp32-node-02',
  DEFAULT_CAMERA_URL:
    import.meta.env.VITE_DEFAULT_CAMERA_URL ||
    'http://localhost:8000/api/v1/camera/usb/ai-stream?device_code=esp32-node-02&camera_index=0&fps=6&analyze_every_n=5',
  AI_INFERENCE_URL:
    import.meta.env.VITE_AI_INFERENCE_URL ||
    'http://localhost:8000/api/v1/camera/usb/capture?device_code=esp32-node-02&camera_index=0',
};
