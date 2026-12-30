export const MOBILE_ENV = {
  DATA_MODE: 'api', // 'mock' | 'api'
  DEVICE_CODE: 'esp32-node-02',
  API_BASE_URL: 'http://192.168.69.122:8000/api/v1',
  WS_URL: 'ws://192.168.69.122:8000/ws/dashboard',
  CAMERA_STREAM_URL:
    'http://192.168.69.122:8000/api/v1/camera/usb/ai-stream?device_code=esp32-node-02&camera_index=0&fps=6&analyze_every_n=5',
  AI_INFERENCE_URL:
    'http://192.168.69.122:8000/api/v1/camera/usb/capture?device_code=esp32-node-02&camera_index=0',
  SAFETY_PIN: '1234',
};
