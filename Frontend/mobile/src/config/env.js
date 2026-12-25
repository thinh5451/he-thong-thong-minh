export const MOBILE_ENV = {
  DATA_MODE: 'api', // 'mock' | 'api'
  DEVICE_CODE: 'esp32-node-01',
  API_BASE_URL: 'http://192.168.69.103:8000/api/v1',
  CAMERA_STREAM_URL:
    'http://192.168.69.103:8000/api/v1/camera/usb/stream?camera_index=1&fps=12',
  AI_INFERENCE_URL:
    'http://192.168.69.103:8000/api/v1/camera/usb/capture?device_code=esp32-node-01&camera_index=1',
  SAFETY_PIN: '1234',
};
