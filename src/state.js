import { aspectRatio } from './camera/projection.js'

// One instance per viewport. Saved views use Euler angles, while browser
// sessions and portable project poses store the equivalent quaternion.
export const nameLimit = 40
export const enableAllPreviews = false
export function createStudio(camera, subject) {
  return {
    subject,
    camera,
    sceneKey: null,
    library: { views: [] },
    selectedCamera: undefined,
    lens: 35,
    aspect: '2.39:1',
    get ratio() {
      return aspectRatio(this.aspect)
    },
    dirty: true,
    fields: {},
    viewer: {},
    lightingState: null,
    view() {
      return {
        position: camera.position.toArray(),
        rotation: camera.rotation.toArray(),
        lens: this.lens,
        aspect: this.aspect,
      }
    },
    pose() {
      return {
        selectedCamera: this.selectedCamera,
        position: camera.position.toArray(),
        rotation: camera.quaternion.toArray(),
        lens: this.lens,
        aspect: this.aspect,
      }
    },
    get environment() {
      const { sunTurn, cover, power } = this.fields
      return { rotation: +sunTurn, cover: cover / 100, power: power / 100 }
    },
    get timeOfDay() {
      const t = +this.fields.hour
      return [Math.floor(t / 60), t % 60]
        .map((x) => String(x).padStart(2, '0'))
        .join(':')
    },
    get config() {
      const f = this.fields
      return {
        style: f.style,
        resolution: +f.resolution,
        samples: +f.quality,
        quality: { 2: 'Draft', 16: 'Standard', 64: 'High' }[f.quality],
        denoise: f.denoise,
        original: f.lightingMode === 'original',
        exposure: +f.exposure,
        contrast: f.contrast / 100,
        ao: f.ao,
        range: +f.depthRange,
        all:
          enableAllPreviews &&
          !!this.subject.sourceId &&
          f.style !== 'cycles' &&
          f.allGuides,
        saveMetadata: f.saveMetadata,
        viewer: this.viewer,
        environment: this.environment,
        timeOfDay: this.timeOfDay,
      }
    },
  }
}
