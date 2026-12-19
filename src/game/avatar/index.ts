/** M11-D third-person avatar: realistic Rocketbox human, state machine, spring arm, cloak styling. */
export { AvatarController } from './AvatarController'
export type {
  AvatarControllerOptions,
  AvatarGltfLike,
  AvatarLocomotionState,
  AvatarMoveInput,
  AvatarSnapshot,
  AvatarUpdatable,
} from './AvatarController'
export { SpringArmCamera } from './SpringArmCamera'
export type { SpringArmCameraOptions, SpringArmPose, SpringArmResult } from './SpringArmCamera'
export { Cloak } from './Cloak'
export type { CloakOptions } from './Cloak'
export { dressXingzhe, undressXingzhe, makeCloakTexture } from './xingzheStyle'
export type { XingzheStyle } from './xingzheStyle'
