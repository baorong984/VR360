/*
 * @Author: Maicro-bao baorong@airia.cn
 * @Date: 2025-11-03 14:08:27
 * @LastEditors: Maicro-bao baorong@airia.cn
 * @LastEditTime: 2025-11-03 14:08:37
 * @FilePath: \VR360\webpack.config.js
 * @Description:
 * Copyright (c) 2025 by maicro, All Rights Reserved.
 */
const path = require("path");

module.exports = {
  entry: "./dist/geopano.js", // 入口文件
  output: {
    filename: "geopano.js", // 输出文件名
    path: path.resolve(__dirname, "dist222"), // 输出目录
    library: "MySDK", // 指定SDK的全局变量名
    libraryTarget: "umd", // 支持多种模块定义方式（CommonJS, AMD, Global等）
  },
  module: {
    rules: [
      {
        test: /\.js$/,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader", // 使用Babel来转译ES6代码
          options: {
            presets: ["@babel/preset-env"],
          },
        },
      },
    ],
  },
};
