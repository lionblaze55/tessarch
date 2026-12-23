// The Android app: a WebView showing the game, plus the things a web page can't do itself:
// saving files, the clipboard and installing updates. The game is built from src/ by
// tools/build.js on every build.
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The version comes from package.json, so there's one place to change it.
// 1.2.0 becomes version code 10200.
val gameVersion = Regex("\"version\": \"([0-9.]+)\"").find(rootProject.file("package.json").readText())!!.groupValues[1]
val gameVersionCode = gameVersion.split('.').map { it.toInt() }.let { (major, minor, patch) -> major * 10000 + minor * 100 + patch }

/** Runs tools/build.js and puts index.html where the app's assets are picked up. */
val buildGame by tasks.registering(Exec::class) {
    val out = layout.buildDirectory.dir("game")
    inputs.dir(rootProject.file("src"))
    inputs.dir(rootProject.file("tools"))
    inputs.file(rootProject.file("package.json"))
    outputs.dir(out)
    commandLine("node", rootProject.file("tools/build.js").path, "--app", out.get().asFile.path)
}

android {
    namespace = "com.tessarch.game"
    compileSdk = 35

    defaultConfig {
        // Don't change the id: Android would treat it as a different app, without the old saves.
        applicationId = "com.tessarch.game"
        minSdk = 24
        targetSdk = 34
        versionCode = gameVersionCode
        versionName = gameVersion
    }

    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("game"))

    // Release signing. The keystore comes through environment variables (from tools/drop-release.sh,
    // or repository secrets on GitHub). Without them release builds use the debug key, so they still
    // install, but not over a real release. See docs/Releasing.md.
    val ksFile = System.getenv("TESSARCH_KEYSTORE")?.let { file(it) }?.takeIf { it.exists() }
    signingConfigs {
        if (ksFile != null) create("release") {
            storeFile = ksFile
            storePassword = System.getenv("TESSARCH_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("TESSARCH_KEY_ALIAS")
            keyPassword = System.getenv("TESSARCH_KEY_PASSWORD")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

tasks.named("preBuild") { dependsOn(buildGame) }

dependencies {
    // FileProvider, which hands a downloaded update to Android's installer
    implementation("androidx.core:core:1.13.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303") // Android's org.json is only a stub in unit tests
}
