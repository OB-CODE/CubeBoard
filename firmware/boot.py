# Names the drive CUBEBOARD. Runs once at power-up (unplug/replug after changing).
import storage

storage.remount("/", readonly=False)
storage.getmount("/").label = "CUBEBOARD"
storage.remount("/", readonly=True)
