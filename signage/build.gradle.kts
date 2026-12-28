// BenPub: app ekran piblisite pou biznis (tankou Bulletin). App apa, li pa gen anyen pou wè ak IPTV.
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.galaxytvstick.benpub"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.galaxytvstick.benpub"
        minSdk = 22
        targetSdk = 34
        // Vèsyon an monte sèlman lè app BenPub la chanje (signage/version.txt), pa chak fwa CI a bati
        val v = file("version.txt").readText().trim().toInt()
        versionCode = v
        versionName = "1.$v"
        buildConfigField("String", "API", "\"https://panel.galaxytvstick.net/api\"")
        buildConfigField("String", "RELEASE", "\"https://github.com/bentechtvstick-glitch/bentech-backend/releases/download/apk-latest/\"")
    }

    signingConfigs {
        create("gosmart") {
            storeFile = rootProject.file("signing/galaxy.keystore")
            storePassword = "galaxytv"
            keyAlias = "galaxy"
            keyPassword = "galaxytv"
        }
    }
    buildTypes {
        debug { signingConfig = signingConfigs.getByName("gosmart") }
        release {
            signingConfig = signingConfigs.getByName("gosmart")
            isMinifyEnabled = false
        }
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    val media3 = "1.5.0"
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.4")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.google.zxing:core:3.5.3")
    implementation("io.coil-kt:coil:2.7.0")
    implementation("io.coil-kt:coil-gif:2.7.0")
    implementation("androidx.media3:media3-exoplayer:$media3")
    implementation("androidx.media3:media3-exoplayer-hls:$media3")
    implementation("androidx.media3:media3-ui:$media3")
    implementation("androidx.media3:media3-datasource-okhttp:$media3")
    implementation("androidx.media3:media3-database:$media3")
}
